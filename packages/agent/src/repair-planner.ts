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
      storage: z.enum(['none','existing object','existing module state','custom DOM event']),
      writer: note, reader: note, sharedName: note, dataSource: note,
    }),
    changes: z.strictObject(Object.fromEntries(blocks.map(block => [block.name, note]))),
  });
  const plan = await model('Planner',
    'Use the observed behavior and original code to identify the cause and plan a minimal repair. Give one short implementation objective for each named function. Use "unchanged" for a symbol that needs no edit. Coordinate cross-function state explicitly: name its available data source, storage mechanism, exact shared name, writer and reader. Distinct functions cannot share local variables. Existing declarations, argument lists, callers and unrelated behavior are immutable. Modal keyboard containment must still let users reach different controls with native Tab and Shift+Tab.',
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
        const reply = await model('Source Engineer',
          'Synthesize one coherent JavaScript patch. Return every function in allowedFunctions as a complete JavaScript declaration, including functions you leave unchanged. Keep each exported name and exact argument list. Keep the existing Escape, backdrop and animation paths. The actual original module functions must share any state they need. The end-to-end behavior and references override an incorrect planning detail. Preserve native keyboard movement within the boundaries. Address any previous rejection before generating the new candidate.' +
          (diagnostics ? ' The previous draft was rejected. Address the validation diagnostic first.' : ''),
          { ...(diagnostics ? { rejectedDraft:diagnostics } : {}), ...jointContext }, z.string().min(1).max(24_000),
          options.nativeReasoning && retry === 0 ? 5000 : 2400, true, retry > 0);
        const fenced = [...reply.matchAll(/\x60{3}(?:javascript|js)?[ \t]*\n([\s\S]*?)\n[ \t]*\x60{3}/gi)];
        const code = (fenced.length ? fenced.map(match=>match[1]).join('\n\n') : reply).trim();
        try {
          const functions = extractSourceFunctions(code);
          if (functions.size !== blocks.length || blocks.some(block=>!functions.has(block.name))) {
            throw new Error('Return each reviewed function once, including unchanged functions, with no outside declarations.');
          }
          const chosen = blocks.flatMap(block => {
            const replacement = functions.get(block.name);
            if (!replacement || replacement === block.text) return [];
            checkFunctionReplacement(block.text,replacement);
            return [{ block, replacement }];
          });
          const next = applyAnchoredEdits(original,chosen.map(item=>({before:item.block.text, after:item.replacement})));
          const syntax = syntaxIssue(next);
          const undefineds = syntax ? [] : analysis.compare(next);
          if (syntax || undefineds.length) throw new Error(syntax ?? undefineds.slice(0,3).join(' '));
          record('Static Validator','SOURCE_VALIDATED', { symbols: chosen.map(item=>item.block.name),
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
