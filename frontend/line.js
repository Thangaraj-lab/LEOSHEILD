const line = {
  lotId: sessionStorage.getItem('leo_line_lot') || '',
  revision: 0,
  imageUrl: null,
  inFlight: false,
};
const trayNames = {
  ACCEPTED: 'Accepted tray',
  GRADE: 'Graded tray',
  HOLD: 'Hold tray',
  REJECT: 'Reject tray',
};
const liveStates = ['pending', 'capturing', 'analyzing'];
const stateLabel = value => String(value || 'Unreported').replaceAll('_', ' ');
const timeLabel = value => value ? new Date(value).toLocaleString() : '—';

function lineSteps(active) {
  return `<ol class="line-steps" aria-label="Line workflow">${['Intake', 'Tag & capture', 'Review', 'Sort', 'Record'].map((label, index) =>
    `<li class="${index <= active ? 'reached' : ''}" ${index === active ? 'aria-current="step"' : ''}><span>${index + 1}</span>${label}</li>`).join('')}</ol>`;
}

function studioHeading(kicker, title, description, action = '') {
  return `<header class="studio-heading"><div><p class="studio-kicker">${kicker}</p><h1>${title}</h1><p>${description}</p></div>${action}</header>`;
}

function studioPanel(title, content, extra = '') {
  return `<section class="studio-panel ${extra}"><h2>${title}</h2>${content}</section>`;
}

function studioStage(content, label) {
  return `<div class="studio-stage"><div class="stage-top"><span>${label}</span><span>INSPECTION STUDIO</span></div><div class="studio-scene">${content}</div></div>`;
}

function stagePlaceholder(title, detail, icon = '⌖') {
  return `<div class="stage-empty"><div class="stage-target" aria-hidden="true">${icon}</div><strong>${title}</strong><span>${detail}</span></div>`;
}

function linePhase(piece) {
  if (!piece) return 0;
  if (piece.sorted_at) return 4;
  if (piece.decision) return 3;
  return piece.inspection ? 2 : 1;
}

function trayBadge(destination) {
  return `<span class="tray-chip tray-${destination || 'ACTIVE'}">${trayNames[destination] || 'On station'}</span>`;
}

function clearStudioImage() {
  if (!line.imageUrl) return;
  URL.revokeObjectURL(line.imageUrl);
  line.imageUrl = null;
}

function lineJson(method, body) {
  return {method, body: JSON.stringify(body)};
}

async function linePage() {
  const revision = ++line.revision;
  const [piece, lots] = await Promise.all([api('/line/active'), api('/lots')]);
  if (revision !== line.revision || state.view !== 'line') return;
  if (piece) {
    setLineLot(piece.lot_id);
    return showLinePiece(piece.product_id);
  }
  const openLots = lots.filter(lot => !lot.is_mock && !lot.dispatched && PROFILE[lot.product_type] && lot.product_count < lot.expected_quantity);
  const selected = openLots.find(lot => lot.id === line.lotId) || openLots[0];
  clearStudioImage();
  $('#content').innerHTML = studioHeading('PRODUCTION / WORKSTATION', 'Production line',
    'Inspect one piece at a time, from the first tag to the final tray.',
    '<button class="quiet" data-view="records">Piece records</button>') + lineSteps(0) +
    `<div class="studio-grid"><div>${studioStage(stagePlaceholder('Ready for the next piece',
      'Place one piece in the inspection area and keep it there until routing is confirmed.'), 'STATION READY')}</div>
      <div class="studio-rail">${studioPanel('Start a piece', openLots.length ? `
      <form id="line-start"><label class="field">Production lot<select name="lot_id" required>
        ${openLots.map(lot => `<option value="${lot.id}" ${lot.id === selected.id ? 'selected' : ''}>${esc(lot.code)} · ${esc(lot.product_type)}</option>`).join('')}
      </select></label><p class="studio-note" id="line-lot-count"></p><button class="primary" type="submit">Generate piece ID</button></form>`
      : '<p>No lot has room for a new piece.</p><button class="primary" data-action="new-lot">Create production lot</button>')}
      ${studioPanel('Sorting trays', '<div class="tray-key">' + Object.keys(trayNames).map(trayBadge).join('') + '</div>')}</div></div>`;
  if (selected) {
    const select = $('#line-start select');
    function updateLot() {
      const lot = openLots.find(item => item.id === select.value);
      setLineLot(lot.id);
      $('#line-lot-count').textContent = `${lot.product_count} of ${lot.expected_quantity} pieces registered`;
    }
    select.addEventListener('change', updateLot);
    updateLot();
    bindLineForm($('#line-start'), async values => {
      const next = await api('/line/pieces', lineJson('POST', values));
      await showLinePiece(next.product_id);
    });
  }
}

function setLineLot(lotId) {
  line.lotId = lotId;
  sessionStorage.setItem('leo_line_lot', lotId);
}

function bindLineForm(form, action) {
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (line.inFlight) return;
    const data = new FormData(form);
    const submitter = event.submitter;
    if (submitter?.name) data.set(submitter.name, submitter.value);
    const buttons = [...form.querySelectorAll('button[type=submit]:not(:disabled)')];
    const error = form.querySelector('.line-form-error') || document.createElement('p');
    error.className = 'line-form-error';
    error.setAttribute('role', 'alert');
    if (!error.parentNode) form.append(error);
    error.textContent = '';
    buttons.forEach(button => { button.disabled = true; });
    line.inFlight = true;
    try {
      await action(Object.fromEntries(data), data);
    } catch (failure) {
      error.textContent = failure.message;
      if (form.isConnected && /tag mismatch/i.test(failure.message)) form.elements.tag?.select();
    } finally {
      line.inFlight = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  });
}

function lineTagField(text) {
  return `<label class="field">${text}<input name="tag" required maxlength="80" placeholder="LS-…" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`;
}

function tagPanel(piece) {
  return studioPanel('Attach the piece tag', `
    <div class="studio-tag"><span>PIECE ID</span><strong>${esc(piece.piece_code)}</strong></div>
    <p>Attach this ID to the current piece or its carrier. Scan or type the ID from the attached label.</p>
    <div class="studio-actions"><button type="button" class="quiet" data-print-tag>Print tag</button></div>
    <form id="line-tag">${lineTagField('ID on the attached label')}<button type="submit" class="primary">Verify tag</button></form>`);
}

function printPieceTag(piece) {
  // Code 39 width patterns for the characters used by generated piece IDs.
  // Reference: https://github.com/zxing/zxing/blob/master/core/src/main/java/com/google/zxing/oned/Code39Reader.java
  const characters = '0123456789ABCDEFLS-*';
  const encodings = [0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064,
    0x109, 0x049, 0x148, 0x019, 0x118, 0x058, 0x043, 0x046, 0x085, 0x094];
  const label = $('#line-print-tag');
  label.innerHTML = `<p>LEO SHIELD · PIECE TAG</p><strong>${esc(piece.piece_code)}</strong><p>Lot ${esc(piece.lot_code)}</p><canvas></canvas>`;
  const symbols = `*${piece.piece_code}*`;
  const unit = 3;
  const canvas = $('canvas', label);
  canvas.width = (symbols.length * 16 + 20) * unit;
  canvas.height = 105;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  let x = 10 * unit;
  for (const symbol of symbols) {
    const code = encodings[characters.indexOf(symbol)];
    for (let index = 0; index < 9; index++) {
      const width = code & (1 << (8 - index)) ? 3 * unit : unit;
      if (index % 2 === 0) context.fillRect(x, 0, width, canvas.height);
      x += width;
    }
    x += unit;
  }
  window.print();
}

function capturePanel(piece) {
  return studioPanel('Capture the tagged piece', `
    <p>Keep ${esc(piece.piece_code)} in the inspection area. Capture the whole piece and keep its tag in frame when possible.</p>
    <form id="line-capture">
      ${cameraMarkup()}
      <label class="field">Photo file<input name="image" type="file" accept="image/jpeg,image/png" required></label>
      <label class="field">Lighting used<select name="lighting_mode">
        ${LIGHTS.map(mode => `<option value="${mode}" ${mode === 'unknown' ? 'selected' : ''}>${mode}</option>`).join('')}
      </select></label>
      <button type="submit" class="primary">Save & analyze</button>
    </form>`);
}

function reviewPanel(record) {
  const result = record.ai_result || {};
  const busy = liveStates.includes(record.state);
  const ready = record.state === 'completed' && result.coverage?.complete === true && result.image_quality?.acceptable === true;
  const coverage = result.coverage?.complete;
  const quality = result.image_quality?.acceptable;
  return studioPanel('Inspector decision', `
    ${record.execution_mode === 'mock' ? '<p class="studio-warning">MOCK DEMO · Sample findings for interface review. This piece cannot be dispatched.</p>' : ''}
    <dl class="studio-facts">
      <div><dt>Analysis</dt><dd id="line-analysis-status">${esc(stateLabel(record.state))}</dd></div>
      <div><dt>AI recommendation</dt><dd>${esc(stateLabel(record.recommendation))}</dd></div>
      <div><dt>Coverage</dt><dd>${coverage === true ? 'Complete' : coverage === false ? 'Incomplete' : 'Unreported'}</dd></div>
      <div><dt>Capture quality</dt><dd>${quality === true ? 'Acceptable' : quality === false ? 'Unacceptable' : 'Unreported'}</dd></div>
    </dl>
    ${result.integration_error ? '<p class="studio-warning">Laptop 1 analysis failed. The photo is saved. Hold this piece or retry after checking the engine.</p>' : ''}
    ${record.state === 'awaiting_capture' ? '<p class="studio-warning">Laptop 1 requested more evidence. See Engine activity below. The current API does not submit supplemental images.</p>' : ''}
    <form id="line-review">
      <label class="field">Decision<select name="outcome" required>
        <option value="">Choose outcome</option>
        <option value="PASS" ${ready && record.execution_mode !== 'mock' ? '' : 'disabled'}>Pass</option>
        <option value="GRADE" ${ready && record.execution_mode !== 'mock' ? '' : 'disabled'}>Grade</option>
        <option value="HOLD">Hold for review</option>
        <option value="REJECT" ${busy ? 'disabled' : ''}>Reject</option>
      </select></label>
      <label class="field hidden" id="line-grade">Grade<input name="grade" maxlength="40"></label>
      <label class="field">Reason<textarea name="notes" maxlength="1000" required></textarea></label>
      <button class="primary" type="submit">Save decision</button>
    </form>
    ${busy && result.inspection_id ? '<button class="quiet line-retry" type="button" data-check-analysis>Check analysis status</button>' : ''}
    ${!busy && record.state !== 'completed' ? '<button class="quiet line-retry" type="button" data-recapture>Capture a new inspection</button>' : ''}`);
}

function sortPanel(piece) {
  const destination = piece.suggested_destination;
  return studioPanel('Confirm physical sort', `
    <div class="tray-instruction tray-${destination}"><span>PLACE IN</span><strong>${trayNames[destination]}</strong></div>
    <p>Move <strong>${esc(piece.piece_code)}</strong> to the tray above. Scan or type the tag on the piece you moved.</p>
    <form id="line-sort">${lineTagField('ID on the piece in the tray')}
      <button class="primary" type="submit">Confirm piece in tray</button>
    </form>
    <button type="button" class="quiet line-retry" data-review-again>Change decision</button>`);
}

function lineFindings(record) {
  if (!record) return '';
  const defects = record.defects || [];
  return studioPanel('Defect findings', defects.length ? `<ul class="studio-findings">${defects.map((item, index) => {
    const position = [item.x, item.y, item.width, item.height].every(Number.isFinite);
    return `<li><span class="finding-number">${index + 1}</span><div><strong>${esc(item.label)}</strong>
      <span>${esc(stateLabel(item.status))}${position ? '' : ' · No image location'}</span></div></li>`;
  }).join('')}</ul>` : '<p>No defect findings recorded for this attempt.</p>');
}

function evidenceStage(record) {
  const captures = record?.captures || [];
  const name = captures.length ? 'RECORDED EVIDENCE' : 'AWAITING PHOTO';
  return studioStage(captures.length ? `
    <div class="image-stage studio-photo-stage"><div class="image-transform">
      <img id="line-evidence-image" alt="Recorded piece evidence"><svg class="defect-overlay" aria-label="Defect locations"></svg>
    </div></div>
    <p class="stage-photo-status" id="line-photo-status" role="status"></p>`
    : stagePlaceholder('Capture stage', 'The real photo of this piece will appear here.'), name) +
    (captures.length ? `<div class="studio-photo-tools">
      <div class="studio-captures" aria-label="Saved photographs">${captures.map(capture =>
        `<button type="button" class="quiet" data-line-capture="${capture.id}" aria-pressed="false">Photo ${capture.sequence} · ${esc(capture.lighting_mode)}</button>`).join('')}</div>
      <div class="studio-tools"><button class="quiet" data-zoom="out" aria-label="Zoom out">−</button><button class="quiet" data-zoom="reset">Reset</button><button class="quiet" data-zoom="in" aria-label="Zoom in">+</button></div>
    </div>` : '');
}

async function showLinePhoto(record, captureId) {
  const capture = record.captures.find(item => item.id === captureId);
  const image = $('#line-evidence-image');
  const status = $('#line-photo-status');
  if (!capture || !image || !status) return;
  const choice = crypto.randomUUID();
  image.dataset.choice = choice;
  $('[data-line-capture]')?.parentElement.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.lineCapture === captureId));
  });
  image.removeAttribute('src');
  image.nextElementSibling.replaceChildren();
  clearStudioImage();
  resetPanZoom();
  applyTransform();
  status.textContent = 'Loading photo…';
  try {
    const response = await fetch(capture.image_url, {headers: {Authorization: `Bearer ${state.token}`}});
    if (!response.ok) throw new Error('Photo unavailable');
    const blob = await response.blob();
    if (!image.isConnected || image.dataset.choice !== choice) return;
    line.imageUrl = URL.createObjectURL(blob);
    image.src = line.imageUrl;
    await image.decode();
    if (!image.isConnected || image.dataset.choice !== choice) return;
    if (capture.sequence === 1) renderDefectOverlay(record.defects || []);
    status.textContent = `Photo ${capture.sequence} · ${capture.metadata.width || '—'} × ${capture.metadata.height || '—'}${capture.sequence !== 1 ? ' · Supplemental evidence' : ''}`;
    status.title = `SHA-256: ${capture.sha256}`;
  } catch {
    if (image.isConnected && image.dataset.choice === choice) status.textContent = 'Could not load the saved photo.';
  }
}

async function showLinePiece(productId, options = {}) {
  const revision = ++line.revision;
  const view = state.view;
  const piece = await api(`/line/pieces/${productId}`);
  const inspectionId = options.inspectionId || piece.inspection?.id;
  const record = inspectionId ? await api(`/inspections/${inspectionId}`) : null;
  if (revision !== line.revision || state.view !== view) return;

  stopCamera();
  clearStudioImage();
  const archive = view === 'records';
  const recapture = !archive && options.recapture && !piece.sorted_at && !liveStates.includes(record?.state);
  const reviewAgain = !archive && options.review && !piece.sorted_at;
  const phase = recapture ? 1 : reviewAgain ? 2 : linePhase(piece);
  const canCapture = !archive && piece.tagged_at && phase === 1;
  const canReview = !archive && phase === 2;
  const canSort = !archive && phase === 3;
  const selected = record?.captures.find(capture => capture.id === options.captureId) || record?.captures[0];
  const headline = canCapture ? 'Capture this piece' : !piece.tagged_at && !archive ? 'Identify this piece'
    : canReview ? 'Review this piece' : canSort ? 'Sort this piece' : 'Piece record';

  const detail = canCapture ? capturePanel(piece) : !piece.tagged_at && !archive ? tagPanel(piece)
    : canReview ? reviewPanel(record) : canSort ? sortPanel(piece) : pieceSummary(piece, record, archive);
  const stage = canCapture ? studioStage(stagePlaceholder('Frame the tagged piece',
    'Open the local camera or select a photo from the inspection station.'), 'CAPTURE PREVIEW') : evidenceStage(record);
  $('#content').innerHTML = studioHeading(`LOT ${esc(piece.lot_code)} / ${esc(piece.product_type.toUpperCase())}`, headline,
    `<span class="heading-piece-id">${esc(piece.piece_code)}</span> ${trayBadge(piece.destination)}${record?.execution_mode === 'mock' ? ' <span class="tray-chip tray-HOLD">MOCK DEMO</span>' : ''}`,
    archive ? '<button class="quiet" data-view="records">Back to records</button>' : '') +
    lineSteps(phase) + `<div class="studio-grid">
      <div class="studio-work">${stage}${record ? recordTools(piece, record, archive, canReview) : ''}</div>
      <aside class="studio-rail">${detail}${lineFindings(record)}</aside>
    </div>`;
  const work = $('#content .studio-work');
  $('#line-tag input, #line-sort input')?.focus({preventScroll: true});
  if (selected && !canCapture) {
    attachPanZoom();
    void showLinePhoto(record, selected.id);
    work.querySelectorAll('[data-line-capture]').forEach(button => {
      button.onclick = () => showLinePhoto(record, button.dataset.lineCapture);
    });
  }
  if (archive) {
    $('#line-attempt')?.addEventListener('change', event => {
      void showLinePiece(productId, {inspectionId: event.target.value}).catch(error => toast(error.message, true));
    });
    return;
  }

  $('[data-print-tag]')?.addEventListener('click', () => printPieceTag(piece));
  bindLineForm($('#line-tag'), async values => {
    await api(`/line/pieces/${productId}/tag`, lineJson('POST', values));
    if (state.view === view) await showLinePiece(productId);
  });
  if (canCapture) {
    const form = $('#line-capture');
    const fileInput = form.elements.image;
    const scene = $('.studio-scene', work);
    bindCamera(form);
    const video = $('video', form);
    scene.append(video);
    fileInput.addEventListener('change', () => showCapturePreview(fileInput.files[0], scene, video));
    let requestKey = crypto.randomUUID();
    form.addEventListener('change', () => { requestKey = crypto.randomUUID(); });
    bindLineForm(form, async (_, data) => {
      stopCamera();
      data.set('industry_profile', PROFILE[piece.product_type]);
      await api(`/products/${productId}/inspections`, {
        method: 'POST', headers: {'Idempotency-Key': requestKey}, body: data,
      });
      if (state.view === view) await showLinePiece(productId);
    });
  }
  if (canReview) {
    const form = $('#line-review');
    const updateGrade = () => {
      const grading = form.elements.outcome.value === 'GRADE';
      $('#line-grade').classList.toggle('hidden', !grading);
      form.elements.grade.required = grading;
    };
    const draft = options.draft || (reviewAgain ? piece.decision : null);
    if (draft) {
      form.elements.outcome.value = draft.outcome || '';
      form.elements.grade.value = draft.grade || '';
      form.elements.notes.value = draft.notes || '';
    }
    form.elements.outcome.addEventListener('change', updateGrade);
    updateGrade();
    bindLineForm(form, async values => {
      if (values.outcome !== 'GRADE') values.grade = null;
      await api(`/inspections/${record.id}/decisions`, lineJson('POST', values));
      if (state.view === view) await showLinePiece(productId);
    });
    bindLineForm($('#line-add-photo'), async (_, data) => {
      const saved = await api(`/inspections/${record.id}/evidence`, {method: 'POST', body: data});
      if (state.view === view) await showLinePiece(productId, {review: reviewAgain, captureId: saved.id, draft: Object.fromEntries(new FormData(form))});
    });
    const refresh = () => refreshLineAnalysis(piece, record, revision, view, form, options);
    $('[data-check-analysis]')?.addEventListener('click', () => void refresh());
    if (liveStates.includes(record.state) && record.ai_result?.inspection_id) void pollLineAnalysis(refresh, revision, view);
    $('[data-recapture]')?.addEventListener('click', () => {
      void showLinePiece(productId, {recapture: true}).catch(error => toast(error.message, true));
    });
  }
  bindLineForm($('#line-sort'), async values => {
    await api(`/line/pieces/${productId}/sort`, lineJson('POST', {
      tag: values.tag, decision_id: piece.decision.id, destination: piece.suggested_destination,
    }));
    if (state.view === view) await showLinePiece(productId);
  });
  $('[data-review-again]')?.addEventListener('click', () => {
    void showLinePiece(productId, {review: true}).catch(error => toast(error.message, true));
  });
}

function showCapturePreview(file, scene, video) {
  if (!file) return;
  clearStudioImage();
  scene.querySelector('.stage-empty')?.remove();
  scene.querySelector('.studio-still')?.remove();
  const img = document.createElement('img');
  img.className = 'studio-still';
  img.alt = 'Ready to submit photo of the tagged piece';
  line.imageUrl = URL.createObjectURL(file);
  img.src = line.imageUrl;
  scene.insertBefore(img, video);
}

function recordTools(piece, record, archive, canReview) {
  const photos = canReview ? `<details class="studio-disclosure"><summary>Add a supplemental photo</summary>
    <form id="line-add-photo"><label class="field">Additional view<input type="file" name="image" accept="image/jpeg,image/png" required></label>
      <label class="field">Lighting used<select name="lighting_mode">${LIGHTS.map(mode => `<option value="${mode}" ${mode === 'unknown' ? 'selected' : ''}>${mode}</option>`).join('')}</select></label>
      <button class="quiet" type="submit">Save locally</button>
    </form></details>` : '';
  const events = record.ai_result?.actions;
  const attempts = archive && piece.attempts.length > 1 ? `<label class="field">Inspection attempt<select id="line-attempt">
    ${piece.attempts.map((attempt, index) => `<option value="${attempt.id}" ${attempt.id === record.id ? 'selected' : ''}>
      ${index === 0 ? 'Latest · ' : ''}${esc(timeLabel(attempt.created_at))} · ${esc(stateLabel(attempt.state))}</option>`).join('')}
  </select></label>` : '';
  const activity = Array.isArray(events) && events.length ? `<ul>${events.map(action =>
    `<li>${esc(action.instruction || action.reason || action.description || action.action || action.type || 'Activity recorded')}</li>`).join('')}</ul>`
    : '<p>No action messages recorded for this attempt.</p>';
  return `<div class="studio-record-tools">${attempts}
    <button type="button" class="quiet" data-report-inspection="${record.id}">Download piece PDF</button>
    ${canReview ? `<button type="button" class="quiet" data-open-inspection="${record.id}">Edit defect annotations</button>` : ''}
    <details class="studio-disclosure"><summary>Engine activity</summary>${activity}</details>${photos}</div>`;
}

function pieceSummary(piece, record, archive) {
  const decision = record?.decision;
  return studioPanel(piece.sorted_at ? 'Routing recorded' : 'Piece status', `
    ${piece.sorted_at ? `<div class="tray-instruction tray-${piece.destination}"><span>CONFIRMED IN</span><strong>${trayNames[piece.destination]}</strong></div>` : trayBadge(null)}
    <dl class="studio-facts">
      <div><dt>Decision for this attempt</dt><dd>${esc(decision?.outcome || 'Pending')}${decision?.grade ? ` · ${esc(decision.grade)}` : ''}</dd></div>
      <div><dt>Sorted at</dt><dd>${esc(timeLabel(piece.sorted_at))}</dd></div>
    </dl>
    ${decision ? `<p>${esc(decision.notes)}</p>` : ''}
    ${archive && piece.sorted_at ? '' : `<button type="button" data-view="line" class="primary">${piece.sorted_at ? 'Start next piece' : 'Open production line'}</button>`}`);
}

async function refreshLineAnalysis(piece, record, revision, view, form, options) {
  if (line.inFlight || revision !== line.revision || state.view !== view) return true;
  try {
    const result = await api(`/inspections/${record.id}/refresh`, {method: 'POST'});
    if (!form.isConnected || revision !== line.revision) return false;
    if (line.inFlight) return true;
    $('#line-analysis-status').textContent = stateLabel(result.state);
    if (!result.pollable && result.inspection) {
      await showLinePiece(piece.product_id, {...options, draft: Object.fromEntries(new FormData(form))});
      return false;
    }
    if (result.error) $('#line-analysis-status').textContent = `${stateLabel(result.state)} · status unavailable`;
    return result.pollable;
  } catch {
    if (form.isConnected) $('#line-analysis-status').textContent = 'Could not check status';
    return true;
  }
}

async function pollLineAnalysis(refresh, revision, view) {
  for (let check = 0; check < 45; check++) {
    await new Promise(resolve => setTimeout(resolve, 2500));
    if (revision !== line.revision || state.view !== view || !state.token) return;
    if (!(await refresh())) return;
  }
  const status = $('#line-analysis-status');
  if (status && revision === line.revision) status.textContent = 'Waiting on Laptop 1. Check status or record Hold.';
}

async function pieceRecordsPage(query = '') {
  const revision = ++line.revision;
  const records = await api(`/line/pieces?q=${encodeURIComponent(query)}`);
  if (revision !== line.revision || state.view !== 'records') return;
  clearStudioImage();
  $('#content').innerHTML = studioHeading('PRODUCTION / TRACEABILITY', 'Piece records',
    'Find a tagged piece by ID or lot. Open its evidence, inspection history and PDF.',
    '<button class="quiet" data-view="line">Production line</button>') +
    studioPanel('Find a piece', `<form class="record-search" id="record-search">
      <label class="field">Piece ID or lot<input name="q" value="${esc(query)}" placeholder="Scan the piece tag or enter a lot" maxlength="80"></label>
      <button type="submit" class="primary">Search</button></form>
      ${records.length ? `<div class="piece-record-list">${records.map(piece => `<div class="piece-record-row">
        <div><strong>${esc(piece.piece_code)}</strong><span>${esc(piece.lot_code)} · ${esc(piece.product_type)}</span></div>
        ${trayBadge(piece.destination)}
        <button type="button" class="quiet" data-piece="${piece.product_id}">Open record</button>
      </div>`).join('')}</div>` : '<p>No tagged pieces found. Start a piece on the production line or search a different ID.</p>'}`);
  bindLineForm($('#record-search'), values => pieceRecordsPage(values.q));
  document.querySelectorAll('[data-piece]').forEach(button => {
    button.onclick = () => showLinePiece(button.dataset.piece).catch(error => toast(error.message, true));
  });
}
