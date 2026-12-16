import { sb } from '../supabase';

function csvCell(value) {
  let cell = value == null ? '' : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(cell)) cell = `'${cell}`;
  return `"${cell.replace(/"/g, '""')}"`;
}

import { getDeviceCategory } from './deviceCategory.js';

export function downloadCsv(filename, headers, rows) {
  const contents = [headers, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
  const blob = new Blob(['\uFEFF', contents], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  sb.rpc('record_platform_download', { p_device_type: getDeviceCategory() })
    .then(({ error }) => {
      if (error) console.error('Could not record platform download analytics:', error);
    })
    .catch((error) => console.error('Could not record platform download analytics:', error));
}
