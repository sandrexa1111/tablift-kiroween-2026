import { z } from 'zod';
import { digestJSON } from '../../core/journey-schema.js';
import { applyAnchoredEdits } from './source-anchors.js';
import { checkFunctionReplacement, extractSourceFunctions, identifierCheck, narrowSourceEdit, syntaxIssue } from './repair-validation.js';

const note = z.string().trim().min(1).max(500);
type Generate = <T>(role: string, instruction: string, data: unknown, schema: z.ZodType<T>, outputTokens: number,
  sourceText?: boolean, variation?: boolean) => Promise<T>;
type Block = { name: string; startLine: number; endLine: number };

export async function planRepair(options: {
  excerpt: string; startLine: number; lifecycle: Block[]; original: string;
  evidenceIds: string[]; problem: Record<string, unknown>; model: Generate; nativeSource: boolean; nativeReasoning: boolean;
  record(role: string, kind: string, detail: Record<string, unknown>): void;
}) {
  const { excerpt, startLine, lifecycle, evidenceIds, problem, model, record, original } = options;
  const exact = excerpt.split('\n');
  const blocks = lifecycle.map(block => ({ ...block,
    text: exact.slice(block.startLine - startLine, block.endLine - startLine + 1).join('\n') }));
  const evidence = z.enum(evidenceIds);
  const planSchema = z.strictObject({
    cause: note, evidenceId: evidence, preservation: note,
    coordination: z.strictObject({
      storage: z.enum(['none','existing object','existing module state','private module state','custom DOM event']),
      writer: note, reader: note, sharedName: note, dataSource: note,
    }),
    changes: z.strictObject(Object.fromEntries(blocks.map(block => [block.name, note]))),
  });
  const plan = await model('Planner',
    'Use the observed behavior and original code to identify the cause and plan a minimal repair. Give one short implementation objective for each named function. Use "unchanged" for a symbol that needs no edit. Coordinate cross-function state explicitly: name its available data source, storage mechanism, exact shared name, writer and reader. A private module variable is permitted for joint source synthesis. Distinct functions cannot share local variables. Existing declarations, argument lists, callers and unrelated behavior are immutable. Modal keyboard containment must still let users reach different controls with native Tab and Shift+Tab.',
    { ...problem, originalSource: excerpt, symbols: blocks.map(block => block.name) }, planSchema, 750);
  const steps = blocks.flatMap(block => /^unchanged[.]?$/i.test(plan.changes[block.name]) ? [] :
    [{ symbol: block.name, change: plan.changes[block.name] }]);
  if (!steps.length) throw new Error('The repair plan contains no source changes.');
  record('Planner', 'REPAIR_PLAN', plan);

  const edits: { startLine: number; endLine: number; replacement: string }[] = [];
  const completed: { symbol: string; function: string }[] = [];
  let current = original;
  let related = excerpt;
  const analysis = identifierCheck(original);
  try {
    if (options.nativeSource && !options.nativeReasoning && problem.requireTraversal === true && !problem.lastCandidateOutcome) {
      const currentFunctions = new Map(blocks.map(block => [block.name, block.text]));
      const selectFunctions = (response: string) => {
        const fenced = response.match(/\x60{3}(?:javascript|js)?[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/i);
        return extractSourceFunctions((fenced?.[1] ?? response).trim());
      };
      const propose = (functions: Map<string, string>, state?: string) => blocks.flatMap((block, index) => {
        const source = functions.get(block.name)!;
        const replacement = index === 0 && state ? `${state}\n\n${source}` : source;
        return replacement === block.text ? [] : [{ block, replacement }];
      });
      let privateState: string | undefined;
      const observedHandler = blocks.flatMap(block => {
        const anchor = block.text.split('\n').filter(line => /addEventListener\(['"]keydown['"][^\n]*=>[ \t]*\{[ \t]*$/.test(line));
        return /setup|init|bind/i.test(block.name) && anchor.length === 1 ? [{ ...block, anchor: anchor[0] }] : [];
      }).at(0);
      const stages = [
        { name: 'Keyboard Navigation', goal: 'Implement only the two keyboard boundary cases. Follow the W3C APG dialog pattern: Tab from the last tabbable control moves to the first, and Shift+Tab from the first moves to the last. Both start inside the dialog. Let the browser handle Tab between interior controls. Hidden and disabled inputs are not keyboard stops. Keep Escape and backdrop behavior.', tokens: 1300 },
        { name: 'Focus Lifecycle', goal: 'Restore keyboard focus to the actual invoking element after the dialog closes. Use MDN Document.activeElement to know the current DOM element before it moves into the dialog. The browser Window.opener property identifies another browsing context. Preserve the original close paths. The selected storage must really be shared by these two functions.', tokens: 1650 },
      ];
      for (const stage of stages) {
        let lastDiagnostic: string | undefined;
        for (let retry = 0; retry < 2; retry++) {
          const keyboardHandler = stage.name === 'Keyboard Navigation' ? observedHandler : undefined;
          const accessibleFunctions = stage.name === 'Focus Lifecycle' && observedHandler
            ? new Map([...currentFunctions].filter(([name]) => name !== observedHandler.name)) : currentFunctions;
          const reply = await model(stage.name,
            stage.goal + (keyboardHandler
              ? ' Write the new JavaScript statements that implement this keyboard behavior inside the existing keydown callback. Output only those statements in one JavaScript code block, with no function signature. TABLIFT inserts them immediately after the callback starts. Read the actual handler and the original browser observations. Do not repeat the existing statements.'
              : ' Return one JavaScript code block with the complete original declarations amended for the opener lifecycle. Preserve the existing signatures. Add any necessary private state as one let or const initialized to null or an empty Map, WeakMap, Set or WeakSet. Do not add properties to global objects. A separate validated edit owns keyboard handling.'),
            { stage: stage.name, ...(keyboardHandler ? { currentKeydownHandler:keyboardHandler.text } : { currentFunctions: [...accessibleFunctions.values()] }),
              privateState, observations: problem.evidence, lastDiagnostic, lastReview: problem.previousRejection },
            z.string().min(1).max(15_000), stage.tokens, true, retry > 0);
          try {
            const fragment = reply.match(/\x60{3}(?:javascript|js)?[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/i)?.[1] ?? reply;
            const { functions, state } = keyboardHandler ? {
              functions: new Map([[keyboardHandler.name, applyAnchoredEdits(keyboardHandler.text, [{
                before: keyboardHandler.anchor + '\n',
                after: keyboardHandler.anchor + '\n' + fragment.trimEnd() + '\n',
              }])]]), state: undefined,
            } : selectFunctions(reply);
            if (state && privateState && state !== privateState) throw new Error('Keep the previously validated private declaration unchanged.');
            for (const [name, source] of functions) {
              const prior = accessibleFunctions.get(name);
              if (!prior) throw new Error('Only functions within the approved source region may change.');
              checkFunctionReplacement(prior, source);
            }
            const nextFunctions = new Map([...currentFunctions, ...functions]);
            const changes = propose(nextFunctions, state ?? privateState);
            if (!changes.length || (!state && [...functions].every(([name, value]) => currentFunctions.get(name) === value))) {
              throw new Error('The specialist made no source changes.');
            }
            const next = applyAnchoredEdits(original, changes.map(({block, replacement}) => ({ before: block.text, after: replacement })));
            const syntax = syntaxIssue(next);
            const undefineds = syntax ? [] : analysis.compare(next);
            if (syntax || undefineds.length) throw new Error(syntax ?? undefineds.slice(0, 3).join(' '));
            for (const [name, source] of functions) currentFunctions.set(name, source);
            privateState = state ?? privateState;
            record('Static Validator', 'SOURCE_VALIDATED', { stage: stage.name, symbols: [...functions.keys()],
              privateState: !!privateState, replacementHash: digestJSON(changes.map(item => item.replacement)),
              stageEdits: [...functions].map(([symbol, source]) => ({ symbol, source })),
              ...(state ? { privateDeclaration: state } : {}) });
            lastDiagnostic = undefined;
            break;
          } catch (error) {
            lastDiagnostic = error instanceof Error ? error.message : 'Source validation rejected the draft.';
            record('Static Validator', 'SOURCE_VALIDATION_FAILED', { stage: stage.name, reason: lastDiagnostic });
          }
        }
        if (lastDiagnostic) throw new Error(stage.name + ' could not produce a valid edit: ' + lastDiagnostic);
      }
      return { rationale: plan.cause, evidenceId: plan.evidenceId,
        edits: propose(currentFunctions, privateState).map(({block,replacement})=>narrowSourceEdit(block.text,replacement,block.startLine)) };
    }
    if (options.nativeSource && problem.requireTraversal === true) {
      const jointContext = { ...problem, plannedChanges: plan.changes, coordination:plan.coordination,
        originalFunctions: blocks.map(block => block.text), allowedFunctions: blocks.map(block => block.name),
        references: [
          { source:'https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/', note:'While the dialog is open, Tab and Shift+Tab move to adjacent tabbable controls and wrap only at the two boundaries. Escape closes and focus normally returns to the invoker.' },
          { source:'https://developer.mozilla.org/en-US/docs/Web/API/Document/activeElement', note:'The activeElement property identifies the element with keyboard focus.' },
          { source:'https://developer.mozilla.org/en-US/docs/Web/API/Event/preventDefault', note:'Canceling a keyboard event prevents its native default action.' },
        ] };
      let diagnostics: {reason:string; snippet:string} | undefined;
      for (let retry = 0; retry < 2; retry++) {
        let reply: string;
        try {
          reply = await model('Source Engineer',
            'Synthesize one coherent JavaScript patch. Output one code block with the complete allowedFunctions, including unchanged functions. Keep the original declarations, Escape, backdrop and animation. If necessary, start with one new private let or const initialized to null or an empty Map, WeakMap, Set or WeakSet. Use that state only in the supplied lexical functions. Do not assign new properties on global objects. The required behavior and public references take precedence over the plan. Preserve native keyboard movement between the boundaries. Cover every failed requirement. When prior browser outcomes are available, use them to preserve passing behavior and address the specific remaining failures.' +
            (diagnostics ? ' The previous draft was rejected. Address the validation diagnostic first.' : ''),
            { ...(diagnostics ? { rejectedDraft:diagnostics } : {}), ...jointContext }, z.string().min(1).max(24_000),
            options.nativeReasoning ? (retry === 0 ? 5000 : 1250) : 2400, true, retry > 0);
        } catch (error) {
          if (!options.nativeReasoning || retry > 0 ||
              !(error instanceof Error) || !error.message.includes('output limit')) throw error;
          diagnostics = { reason: error.message, snippet: '' };
          continue;
        }
        const fenced = [...reply.matchAll(/\x60{3}(?:javascript|js)?[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/gi)];
        const code = (fenced.length ? fenced.map(match=>match[1]).join('\n\n') : reply).trim();
        try {
          const { functions, state } = extractSourceFunctions(code);
          if (functions.size !== blocks.length || blocks.some(block=>!functions.has(block.name))) {
            throw new Error('Return each reviewed function once, including unchanged functions, with no outside declarations.');
          }
          const chosen = blocks.flatMap((block, index) => {
            const replacement = functions.get(block.name);
            if (!replacement) return [];
            const full = index === 0 && state ? `${state}\n\n${replacement}` : replacement;
            if (full === block.text) return [];
            checkFunctionReplacement(block.text, replacement);
            return [{ block, replacement: full }];
          });
          const next = applyAnchoredEdits(original,chosen.map(item=>({before:item.block.text, after:item.replacement})));
          const syntax = syntaxIssue(next);
          const undefineds = syntax ? [] : analysis.compare(next);
          if (syntax || undefineds.length) throw new Error(syntax ?? undefineds.slice(0,3).join(' '));
          record('Static Validator','SOURCE_VALIDATED', { symbols: chosen.map(item=>item.block.name), privateState: !!state,
            replacementHash:digestJSON(chosen.map(item=>item.replacement)) });
          return { rationale:plan.cause, evidenceId:plan.evidenceId,
            edits:chosen.map(({block,replacement})=>narrowSourceEdit(block.text,replacement,block.startLine)) };
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Source validation rejected the draft.';
          diagnostics = { reason, snippet:code.slice(0,5500) };
          record('Static Validator','SOURCE_VALIDATION_FAILED', { reason, proposedBytes: Buffer.byteLength(code) });
        }
      }
      throw new Error('No valid joint source repair: ' + diagnostics?.reason);
    }
    for (const block of blocks) {
      const step = steps.find(item => item.symbol === block.name);
      if (!step) continue;
      const lines = block.text.split('\n');
      const body = lines.slice(1, -1).join('\n');
      const anchors = lines.slice(1, -1).flatMap((line, index) => {
        if (!line.trim() || /^\s*(?:\/\/|[}\])]+[;,]?)\s*$/.test(line) ||
            lines.filter(value => value === line).length !== 1 || line.trim().length < 9) return [];
        return [{ id: 'L' + (index + 2), line }];
      });
      if (!anchors.length) throw new Error('The planned function has no unique editable anchors.');
      const byId = new Map(anchors.map(anchor => [anchor.id, anchor.line]));
      const editSchema = z.strictObject({
        changes: z.array(z.strictObject({
          anchor: z.enum(anchors.map(anchor => anchor.id)), action: z.enum(['insert-before','insert-after','replace']),
          code: z.string().min(1).max(2400),
        })).min(1).max(3),
      });
      const instruction = 'Write only the changes for this single named function. Select a unique existing anchor by ID. An insertion preserves the anchor line. Supply only the plain JavaScript statements for each edit, using newlines between complete lines. Use identifiers in scope or declare them. Do not copy the full function or add Markdown fences. Preserve the existing logic outside the planned change.';
      const context = { objective: problem.objective, contract: problem.contract, step, preservation: plan.preservation,
        completePlan: steps, originalFunction: block.text, relatedSource: related, availableAnchors: anchors };
      let feedback: { diagnostic: string; priorChanges: unknown } | undefined;
      let accepted = false;
      for (let retry = 0; retry < 2; retry++) {
        const request = { ...context, ...(feedback ? { feedback } : {}) };
        const fragment = options.nativeSource ? await model('Source Engineer',
          'Modify only originalBody to implement the current symbol step. Output one javascript code block with the complete body and no function signature. TABLIFT supplies the declaration and closing brace. Use only declared variables and existing arguments. Preserve the existing statements in this function outside the planned behavior. Earlier accepted functions show how other steps coordinate. Do not copy their statements or local variables. The plan is advisory when it conflicts with the original call signature.' +
          (feedback ? ' The previous draft was rejected. Fix the specific parser or unbound-name diagnostic shown first. Do not repeat the rejected source.' : ''),
          { ...(feedback ? { rejectedDraft: feedback } : {}), immutableDeclaration:lines[0], originalBody:body,
            objective:problem.objective, contract:problem.contract, step, preservation:plan.preservation, plan:steps,
            coordination:plan.coordination, originalEvidence:problem.evidence, earlierAccepted:completed },
          z.string().min(1).max(7000), 1250, true, retry > 0) : undefined;
        const response = fragment === undefined ? await model('Source Engineer', instruction, request, editSchema, 1100) : undefined;
        try {
          const changes = response?.changes.map(change => {
            const line = byId.get(change.anchor)!;
            const source = change.code.trimEnd();
            if (/^\s*```/.test(source) || source.split('\n').length > 32) throw new Error('Supply at most 32 plain source lines per change.');
            return { before: line + '\n', after:
              (change.action === 'insert-before' ? source + '\n' + line
                : change.action === 'insert-after' ? line + '\n' + source : source) + '\n' };
          });
          const fenced = fragment?.match(/\x60{3}(?:javascript|js)?[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/i);
          const source = fenced?.[1] ?? fragment;
          const revised = source ?? applyAnchoredEdits('\n' + body + '\n', changes!).slice(1,-1);
          const replacement = source?.startsWith(lines[0]) ? source.trimEnd() :
            [lines[0], revised, lines.at(-1)!].join('\n');
          checkFunctionReplacement(block.text,replacement);
          if (replacement === block.text) {
            record('Source Engineer','SOURCE_UNCHANGED', { symbol: block.name });
            accepted = true;
            break;
          }
          const candidate = applyAnchoredEdits(current, [{ before: block.text, after: replacement }]);
          const syntax = syntaxIssue(candidate);
          const undefineds = syntax ? [] : analysis.compare(candidate);
          if (syntax || undefineds.length) throw new Error(syntax ?? undefineds.slice(0, 3).join(' '));
          edits.push(narrowSourceEdit(block.text,replacement,block.startLine));
          completed.push({ symbol: block.name, function: replacement });
          current = candidate;
          related = related.replace(block.text, replacement);
          record('Static Validator','SOURCE_VALIDATED', { symbol: block.name,
            anchors: response?.changes.map(change => change.anchor) ?? [block.name], replacementHash: digestJSON(replacement) });
          accepted = true;
          break;
        } catch (error) {
          const diagnostic = error instanceof Error ? error.message : 'Source validation rejected the draft.';
          feedback = { diagnostic, priorChanges: response?.changes ?? fragment };
          record('Static Validator','SOURCE_VALIDATION_FAILED', { symbol: block.name, reason: diagnostic,
            ...(fragment ? { proposedBytes: Buffer.byteLength(fragment) } : {}) });
        }
      }
      if (!accepted) throw new Error('No valid edits for ' + block.name + ': ' + feedback?.diagnostic);
    }
  } finally { analysis.close(); }
  return { rationale: plan.cause, evidenceId: plan.evidenceId, edits };
}
