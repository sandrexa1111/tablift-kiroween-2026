import './styles.css';
import { renderCapture } from './sections/capture.ts';
import { renderReport } from './sections/report.ts';
import { contractStudio, evidenceLab, externalCase, observatory } from './sections/evidence.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const zip = import.meta.env.BASE_URL + 'tablift-capture.zip';
app.innerHTML = `
  <a class="skip-workspace" href="#workspace">Skip to workspace</a>
  <header class="site-header" id="top">
    <div class="site-header-inner">
      <a class="site-logo" href="#top" aria-label="TABLIFT home">
        <span class="site-logo-mark" aria-hidden="true">↹</span>
        <span class="site-logo-text">TABLIFT</span>
      </a>
      <nav class="site-nav" aria-label="Workspace">
        <a class="nav-btn" href="#capture">Capture</a>
        <a class="nav-btn" href="#contract">Contract</a>
        <a class="nav-btn" href="#verification">Verify</a>
      </nav>
      <a class="btn btn-ghost btn-sm install-top" href="${zip}" download>Download for Chrome <span aria-hidden="true">↓</span></a>
    </div>
  </header>
  <main class="site-main" id="workspace">
    <section class="hero mission-hero" aria-labelledby="mission-heading">
      <div>
        <p class="hero-eyebrow">The agentic accessibility engineer</p>
        <h1 id="mission-heading">Turn a blocked journey<br class="desktop-break"> into a verified repair.</h1>
        <p class="hero-lead">Capture a real keyboard barrier, define the behavior that should work, and test the repair in a browser.</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#capture">Investigate a journey <span aria-hidden="true">↘</span></a>
          <a class="btn btn-ghost" href="#report">Open a report</a>
        </div>
      </div>
      <aside class="mission-map" aria-label="Workflow">
        <div class="keyboard-mark" aria-hidden="true"><span>↹</span><span class="route-dots">···</span><span>↵</span></div>
        <ol>
          <li><a href="#capture"><strong>Discover</strong><span>Record focus as it moves.</span></a></li>
          <li><a href="#contract"><strong>Repair</strong><span>Review an executable requirement.</span></a></li>
          <li><a href="#verification"><strong>Protect</strong><span>Recheck it across revisions.</span></a></li>
        </ol>
      </aside>
    </section>
    <div id="mission-content"></div>
  </main>
  <footer class="site-footer">
    <div class="site-header-inner">
      <strong>TABLIFT</strong>
      <p>Discover. Repair. Protect.</p>
      <a href="${zip}" download>Chrome extension ZIP</a>
    </div>
  </footer>
`;
const content = document.querySelector('#mission-content')!;
content.append(renderCapture(), renderReport(), contractStudio(), evidenceLab(), observatory(), externalCase());

const install = document.createElement('details');
install.id = 'install';
install.className = 'install-guide';
install.innerHTML = `<summary>Install TABLIFT Capture in Chrome</summary>
  <ol><li>Download and extract the extension ZIP.</li>
  <li>Open <code>chrome://extensions</code> and enable Developer mode.</li>
  <li>Choose <strong>Load unpacked</strong> and select the extracted folder.</li>
  <li>On an authorized page, open TABLIFT Capture from the toolbar and choose Start.</li></ol>`;
content.append(install);
