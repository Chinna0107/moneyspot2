export function exportToExcel(filename, headers, rows) {
  const escape = (val) => {
    const s = String(val ?? '').replace(/"/g, '""')
    return `"${s}"`
  }
  const csv = [
    headers.map(escape).join(','),
    ...rows.map(r => r.map(escape).join(','))
  ].join('\n')

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function exportToPDF(title, headers, rows) {
  const win = window.open('', '_blank')
  if (!win) return
  const ths = headers.map(h => `<th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:left;font-size:12px;">${h}</th>`).join('')
  const trs = rows.map(r =>
    `<tr>${r.map(c => `<td style="border:1px solid #e2e8f0;padding:8px;font-size:12px;">${c ?? ''}</td>`).join('')}</tr>`
  ).join('')
  win.document.write(`
    <html>
      <head><title>${title}</title></head>
      <body style="font-family:Arial,sans-serif;padding:20px;">
        <h2 style="margin:0 0 6px;">${title}</h2>
        <p style="margin:0 0 16px;color:#64748b;font-size:12px;">Generated on ${new Date().toLocaleString('en-IN')}</p>
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </body>
    </html>
  `)
  win.document.close()
  win.focus()
  win.print()
}
