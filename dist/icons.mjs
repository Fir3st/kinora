const paths = {
 tree:'M9 2h6v5H9z M2 17h6v5H2z M16 17h6v5h-6z M12 7v5m-7 5v-5h14v5',
 people:'M2 21v-2a5 5 0 015-5h5a5 5 0 015 5v2 M13 7a4 4 0 11-8 0 4 4 0 018 0 M17 4a4 4 0 010 7m2 4q3 1 3 6',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4M17 3v4M3 10h18M8 14h1m4 0h3m-8 3h4',
 agent:'M10 3c0 6-2 9-8 10 6 1 8 3 9 9 1-6 3-8 9-9-6-1-9-4-10-10ZM19 2v6m-3-3h6',
 folder:'M2 7V5a1 1 0 011-1h6l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V7Zm0 3h20',
 cloud:'M6 18a5 5 0 01-.3-10A7 7 0 0119 10a4 4 0 010 8Z',
 download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
 upload:'M4 16v4h16v-4M12 15V3m-5 5 5-5 5 5',
 plus:'M4 12h16M12 4v16', minus:'M4 12h16',
 down:'m6 9 6 6 6-6', close:'M5 5l14 14m0-14L5 19',
 search:'M18 10.5a7.5 7.5 0 11-15 0 7.5 7.5 0 0115 0ZM16 16l5 5',
 heart:'M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5Z',
 more:'M5 11a1 1 0 100 2 1 1 0 000-2M12 11a1 1 0 100 2 1 1 0 000-2M19 11a1 1 0 100 2 1 1 0 000-2',
 share:'M12 21H2v-2a5 5 0 015-5h4q3 0 4 3M13 7a4 4 0 11-8 0 4 4 0 018 0M19 9v8m-4-4h8',
 fit:'M3 9V4h5M16 4h5v5M3 15v5h5m8 0h5v-5',
 lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M7 10V8a5 5 0 0110 0v2m-5 4v3',
 edit:'M4 15 16 3l5 5-12 12-6 1ZM13 6l5 5',
 link:'M10 13a5 5 0 007 .5l3-3a5 5 0 00-7-7L11 5m3 6a5 5 0 00-7-.5l-3 3a5 5 0 007 7L13 19',
 reload:'M20 6v5h-5m5 0a8 8 0 10-1 5',
 eye:'M2 12Q12 -3 22 12 12 27 2 12M15 12a3 3 0 11-6 0 3 3 0 016 0',
 pin:'M19 10q0 5-7 12-7-7-7-12a7 7 0 0114 0M14 10a2 2 0 11-4 0 2 2 0 014 0',
 center:'M20 12a8 8 0 11-16 0 8 8 0 0116 0M12 2v5m0 10v5M2 12h5m10 0h5',
 check:'m4 12 5 5L20 6', menu:'M3 6h18M3 12h18M3 18h18',
 trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
}
export const icon = key => `<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`
export const esc = text => String(text ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const btn = (action,label,symbol='',style='',data='') =>
  `<button type="button" class="${style}" data-cmd="${action}" data-value="${esc(data)}" title="${esc(label)}" aria-label="${esc(label)}">${symbol?icon(symbol):''}${style.includes('square')?'':`<span>${esc(label)}</span>`}</button>`
