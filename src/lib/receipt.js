import { format } from 'date-fns'

const RULER = `<div style="display:flex;align-items:center;gap:6px;margin:20px 0">
  <div style="flex:1;border-top:1.5px dashed #d8d8d8"></div>
  <div style="width:6px;height:6px;border:1.5px solid #d0d0d0;border-radius:50%;flex-shrink:0"></div>
  <div style="flex:1;border-top:1.5px dashed #d8d8d8"></div>
</div>`

function bookRowHTML(b, i) {
  const lvl = [b.exam_level, b.unit, b.part].filter(Boolean).join(' › ')
  return `<div style="display:flex;align-items:flex-start;padding:10px 0;border-bottom:1px solid #f0f0f0">
    <span style="font-size:11px;color:#bbb;width:22px;flex-shrink:0;padding-top:1px">${i + 1}.</span>
    <div style="flex:1;min-width:0">
      <div style="font-size:13px;font-weight:600;color:#1a1a1a;line-height:1.35">${b.title}</div>
      ${lvl ? `<div style="font-size:10px;color:#aaa;margin-top:2px">${lvl}</div>` : ''}
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;padding-left:12px;flex-shrink:0;padding-top:1px">
      ${b.medium ? `<div style="background:#bd0a0a;border-radius:4px;padding:3px 8px;font-size:10px;font-weight:700;color:#fff;letter-spacing:1px;white-space:nowrap;text-align:center">${b.medium === 'both' ? 'HINDI + ENGLISH' : b.medium.toUpperCase()}</div>` : ''}
      <span style="font-size:12px;font-weight:700;color:#555">×${b.qty || 1}</span>
    </div>
  </div>`
}

function fmt(n) {
  return n % 1 === 0 ? String(n) : n.toFixed(2)
}

function allotmentBookRowHTML(b, i, discPct, isReversal = false) {
  const lvl = [b.exam_level, b.unit, b.part].filter(Boolean).join(' › ')
  const mrp = b.unit_mrp || 0
  const qty = Math.abs(b.qty || 1)
  // a per-book discount (set when a take-back drew from several original
  // batches at different rates) always wins over the document-level one
  const rowDisc = b.discount_pct ?? discPct
  const discountedPrice = mrp > 0 ? +(mrp * (1 - rowDisc / 100)).toFixed(2) : 0
  const showPrice = mrp > 0
  const sign = isReversal ? '−' : ''
  const priceColor = isReversal ? '#dc2626' : '#bd0a0a'

  return `<div style="display:flex;align-items:flex-start;padding:10px 0;border-bottom:1px solid #f0f0f0">
    <span style="font-size:11px;color:#bbb;width:22px;flex-shrink:0;padding-top:1px">${i + 1}.</span>
    <div style="flex:1;min-width:0">
      <div style="font-size:13px;font-weight:600;color:#1a1a1a;line-height:1.35">${b.title}</div>
      ${lvl ? `<div style="font-size:10px;color:#aaa;margin-top:2px">${lvl}</div>` : ''}
      ${showPrice && rowDisc > 0 ? `<div style="font-size:10px;color:#bbb;margin-top:2px">MRP <span style="text-decoration:line-through">₹${fmt(mrp)}</span>${isReversal ? ` · ${rowDisc}% off honored` : ''}</div>` : ''}
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;padding-left:12px;flex-shrink:0;padding-top:1px">
      ${isReversal ? `<div style="background:#dc2626;border-radius:4px;padding:3px 8px;font-size:10px;font-weight:700;color:#fff;letter-spacing:1px;white-space:nowrap;text-align:center">RETURNED</div>` : ''}
      ${b.medium ? `<div style="background:#bd0a0a;border-radius:4px;padding:3px 8px;font-size:10px;font-weight:700;color:#fff;letter-spacing:1px;white-space:nowrap;text-align:center">${b.medium === 'both' ? 'HINDI + ENGLISH' : b.medium.toUpperCase()}</div>` : ''}
      ${showPrice
        ? `<div style="text-align:right"><span style="font-size:13px;font-weight:700;color:${priceColor}">${sign}₹${fmt(discountedPrice)}</span><span style="font-size:11px;color:#555"> ×${qty}</span></div>`
        : `<span style="font-size:12px;font-weight:700;color:#555">${sign}×${qty}</span>`
      }
    </div>
  </div>`
}

function pageShell(title, badgeLabel, bodyContent) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <title>${title}</title>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 210mm; background: #fff; }
    body { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; color: #1a1a1a; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
<div style="width:210mm;min-height:297mm;display:flex;flex-direction:column;background:#fff">
  <div style="background:#bd0a0a;padding:30px 48px 26px;text-align:center">
    <div style="font-size:26px;font-weight:800;color:#fff;letter-spacing:-0.4px">Champion Square Notes</div>
    <div style="display:inline-block;margin-top:14px;border:1.5px solid rgba(255,255,255,0.4);color:#fff;font-size:10px;font-weight:700;letter-spacing:3px;padding:5px 18px;border-radius:4px;background:rgba(255,255,255,0.1)">${badgeLabel}</div>
  </div>
  ${bodyContent}
</div>
</body>
</html>`
}

function buildReceiptHTML(data) {
  const { buyer_name, buyer_phone, books, total_price, sold_at, sold_by_name, payment_mode } = data
  const date = sold_at ? format(new Date(sold_at), 'dd MMM yyyy, hh:mm a') : format(new Date(), 'dd MMM yyyy, hh:mm a')

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top">Date</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      ${sold_by_name ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Issued By</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${sold_by_name}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Buyer Name</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${buyer_name}</td></tr>
      ${buyer_phone ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Phone</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${buyer_phone}</td></tr>` : ''}
      ${payment_mode ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Payment</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a;text-transform:capitalize">${payment_mode}</td></tr>` : ''}
    </table>
    ${RULER}
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#bd0a0a;margin-bottom:4px">Books Purchased</div>
    <div>${books.map(bookRowHTML).join('')}</div>
    <div style="border-top:2px solid #1a1a1a;margin-top:16px"></div>
    ${total_price ? `<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0">
      <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Total Amount</span>
      <span style="font-size:26px;font-weight:800;color:#bd0a0a">₹${total_price}</span>
    </div><div style="border-top:2px solid #1a1a1a"></div>` : ''}
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Thank you for your purchase!</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">For queries, contact Champion Square.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Purchase Receipt — Champion Square', 'PURCHASE RECEIPT', body)
}

function buildAllotmentSlipHTML(data) {
  const { distributor_name, distributor_location, distributor_phone, books, allotted_at, allotted_by_name, discount_pct } = data
  const date = format(new Date(allotted_at), 'dd MMM yyyy, hh:mm a')
  const totalQty = books.reduce((s, b) => s + (b.qty || 1), 0)
  const discPct = discount_pct || 0

  const booksWithPrice = books.filter(b => (b.unit_mrp || 0) > 0)
  const hasPrice = booksWithPrice.length > 0
  const totalOriginal = booksWithPrice.reduce((s, b) => s + (b.unit_mrp * (b.qty || 1)), 0)
  const totalDiscounted = booksWithPrice.reduce((s, b) => s + (+(b.unit_mrp * (1 - discPct / 100)).toFixed(2) * (b.qty || 1)), 0)

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top">Date</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      ${allotted_by_name ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Issued By</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${allotted_by_name}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Distributor</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_name}</td></tr>
      ${distributor_location ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Location</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_location}</td></tr>` : ''}
      ${distributor_phone ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Phone</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_phone}</td></tr>` : ''}
      ${discPct > 0 ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Discount</td>
          <td style="padding:6px 0;font-size:13px;font-weight:700;color:#16a34a">${discPct}% off</td></tr>` : ''}
    </table>
    ${RULER}
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#bd0a0a;margin-bottom:4px">Books Dispatched</div>
    <div>${books.map((b, i) => allotmentBookRowHTML(b, i, discPct)).join('')}</div>
    <div style="border-top:2px solid #1a1a1a;margin-top:16px"></div>
    ${hasPrice ? `
      <div style="padding:10px 0 4px">
        ${discPct > 0 ? `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span style="font-size:10px;color:#aaa;font-weight:700;text-transform:uppercase;letter-spacing:1px">Original Total</span>
            <span style="font-size:14px;color:#aaa;text-decoration:line-through">₹${fmt(totalOriginal)}</span>
          </div>
        ` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">${discPct > 0 ? 'Total After Discount' : 'Total Amount'}</span>
          <span style="font-size:26px;font-weight:800;color:#bd0a0a">₹${fmt(totalDiscounted)}</span>
        </div>
        ${discPct > 0 ? `
          <div style="text-align:right;margin-top:4px">
            <span style="font-size:10px;background:#16a34a;color:#fff;padding:2px 10px;border-radius:10px;font-weight:700">SAVED ₹${fmt(+(totalOriginal - totalDiscounted).toFixed(2))}</span>
          </div>
        ` : ''}
      </div>
      <div style="border-top:2px solid #1a1a1a"></div>
    ` : `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Total Books</span>
        <span style="font-size:26px;font-weight:800;color:#bd0a0a">${totalQty}</span>
      </div>
      <div style="border-top:2px solid #1a1a1a"></div>
    `}
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Champion Square Notes</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">For queries, contact Champion Square.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Distributor Slip — Champion Square', 'DISTRIBUTOR SLIP', body)
}

function buildReversalSlipHTML(data) {
  const { distributor_name, distributor_location, distributor_phone, books, returned_at, returned_by_name, discount_pct, original_batch_at } = data
  const date = format(new Date(returned_at), 'dd MMM yyyy, hh:mm a')
  const totalQty = books.reduce((s, b) => s + Math.abs(b.qty || 1), 0)
  const discPct = discount_pct || 0

  const booksWithPrice = books.filter(b => (b.unit_mrp || 0) > 0)
  const hasPrice = booksWithPrice.length > 0
  // a take-back can draw from several original batches at different
  // discount rates — always sum using each book's own rate, never a
  // blended one, so the refund can never mismatch the ledger
  const totalRefunded = booksWithPrice.reduce((s, b) => {
    const d = b.discount_pct ?? discPct
    return s + (+(b.unit_mrp * (1 - d / 100)).toFixed(2) * Math.abs(b.qty || 1))
  }, 0)
  const distinctDiscounts = [...new Set(books.map(b => b.discount_pct ?? discPct))]
  const uniformDiscPct = distinctDiscounts.length === 1 ? distinctDiscounts[0] : null

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top">Date</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      ${returned_by_name ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Received By</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${returned_by_name}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Distributor</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_name}</td></tr>
      ${distributor_location ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Location</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_location}</td></tr>` : ''}
      ${distributor_phone ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Phone</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_phone}</td></tr>` : ''}
      ${original_batch_at ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Against Dispatch</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${format(new Date(original_batch_at), 'dd MMM yyyy')}</td></tr>` : ''}
      ${uniformDiscPct > 0 ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Discount Honored</td>
          <td style="padding:6px 0;font-size:13px;font-weight:700;color:#dc2626">${uniformDiscPct}% (same as original)</td></tr>` : distinctDiscounts.length > 1 ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Discount Honored</td>
          <td style="padding:6px 0;font-size:13px;font-weight:700;color:#dc2626">Mixed — same as original per book, see below</td></tr>` : ''}
    </table>
    ${RULER}
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#dc2626;margin-bottom:4px">Books Returned</div>
    <div>${books.map((b, i) => allotmentBookRowHTML(b, i, discPct, true)).join('')}</div>
    <div style="border-top:2px solid #1a1a1a;margin-top:16px"></div>
    ${hasPrice ? `
      <div style="padding:10px 0 4px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Refunded Amount</span>
          <span style="font-size:26px;font-weight:800;color:#dc2626">−₹${fmt(totalRefunded)}</span>
        </div>
      </div>
      <div style="border-top:2px solid #1a1a1a"></div>
    ` : `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Total Books Returned</span>
        <span style="font-size:26px;font-weight:800;color:#dc2626">${totalQty}</span>
      </div>
      <div style="border-top:2px solid #1a1a1a"></div>
    `}
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Champion Square Notes</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">For queries, contact Champion Square.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Reversal Receipt — Champion Square', 'REVERSAL RECEIPT', body)
}

async function generatePDFFromHTML(html) {
  // Wrap in a hidden 0×0 clip so the iframe doesn't flash on screen,
  // but give the iframe a large explicit height so the browser fully
  // lays out and renders all content before we measure.
  const wrapper = document.createElement('div')
  wrapper.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none'
  document.body.appendChild(wrapper)

  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'width:794px;height:10000px;border:none'
  wrapper.appendChild(iframe)

  iframe.contentDocument.open()
  iframe.contentDocument.write(html)
  iframe.contentDocument.close()

  // Wait for fonts and layout to settle
  await new Promise(resolve => setTimeout(resolve, 700))

  const body = iframe.contentDocument.body
  // Measure the actual receipt/slip wrapper div, not body — body fills the
  // 10000px iframe viewport and would cause blank pages if used directly.
  const contentDiv = body.firstElementChild
  const contentHeight = Math.max(
    contentDiv ? contentDiv.offsetHeight : 0,
    1123
  )

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ])

  const SCALE = 2
  const A4_W_PX = 794
  const A4_H_PX = 1123

  const canvas = await html2canvas(body, {
    scale: SCALE,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth: A4_W_PX,
    windowHeight: contentHeight,
    width: A4_W_PX,
    height: contentHeight,
  })
  document.body.removeChild(wrapper)

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const totalPages = Math.ceil(contentHeight / A4_H_PX)

  for (let page = 0; page < totalPages; page++) {
    const srcY = page * A4_H_PX * SCALE
    const srcH = Math.min(A4_H_PX * SCALE, canvas.height - srcY)
    const slice = document.createElement('canvas')
    slice.width = A4_W_PX * SCALE
    slice.height = A4_H_PX * SCALE
    const ctx = slice.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, slice.width, slice.height)
    ctx.drawImage(canvas, 0, srcY, A4_W_PX * SCALE, srcH, 0, 0, A4_W_PX * SCALE, srcH)
    if (page > 0) pdf.addPage()
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297)
  }

  return pdf.output('blob')
}

export function buildWhatsAppText(data) {
  const { buyer_name, buyer_phone, books, total_price, sold_at, sold_by_name, payment_mode } = data
  const date = sold_at ? format(new Date(sold_at), 'dd MMM yyyy, hh:mm a') : format(new Date(), 'dd MMM yyyy, hh:mm a')
  const bookLines = books.map((b, i) => {
    const lvl = [b.exam_level, b.unit, b.part].filter(Boolean).join(' › ')
    return `${i + 1}. ${b.title}${lvl ? ` (${lvl})` : ''} × ${b.qty || 1}`
  }).join('\n')
  return [
    '*Champion Square — Purchase Receipt*',
    '',
    `Date: ${date}`,
    '',
    '*Buyer Details*',
    `Buyer Name: ${buyer_name}`,
    buyer_phone ? `Phone: ${buyer_phone}` : null,
    payment_mode ? `Payment: ${payment_mode === 'online' ? 'Online' : 'Cash'}` : null,
    sold_by_name ? `Issued by: ${sold_by_name}` : null,
    '',
    '*Books Purchased*',
    bookLines,
    '',
    total_price ? `*Total Amount: ₹${total_price}*` : null,
    '',
    'Thank you for your purchase!\n— Champion Square',
  ].filter(l => l !== null).join('\n')
}

export function printReceipt(data) {
  const html = buildReceiptHTML(data)
  const win = window.open('', '_blank')
  if (!win) return
  win.document.write(html.replace('</body>', '<script>window.onload=function(){window.print()}<\/script></body>'))
  win.document.close()
}

export async function generateReceiptBlob(data) {
  return generatePDFFromHTML(buildReceiptHTML(data))
}

export async function generateAllotmentSlipBlob(data) {
  return generatePDFFromHTML(buildAllotmentSlipHTML(data))
}

export async function generateReversalSlipBlob(data) {
  return generatePDFFromHTML(buildReversalSlipHTML(data))
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function shareReceiptPDF(blob) {
  const file = new File([blob], 'Champion-Square-Receipt.pdf', { type: 'application/pdf' })
  try {
    if (navigator.share) {
      await navigator.share({ files: [file], title: 'Purchase Receipt — Champion Square' })
    } else {
      downloadBlob(blob, 'Champion-Square-Receipt.pdf')
    }
  } catch (e) {
    if (e?.name !== 'AbortError') downloadBlob(blob, 'Champion-Square-Receipt.pdf')
  }
}

export async function downloadAllotmentSlip(blob, distributorName) {
  const filename = `Distributor-Slip-${distributorName.replace(/\s+/g, '-')}.pdf`
  const file = new File([blob], filename, { type: 'application/pdf' })
  try {
    if (navigator.share) {
      await navigator.share({ files: [file], title: `Distributor Slip — ${distributorName}` })
    } else {
      downloadBlob(blob, filename)
    }
  } catch (e) {
    if (e?.name !== 'AbortError') downloadBlob(blob, filename)
  }
}

export function saveSlipFile(blob, distributorName) {
  const filename = `Distributor-Slip-${distributorName.replace(/\s+/g, '-')}.pdf`
  downloadBlob(blob, filename)
}

export async function downloadReversalSlip(blob, distributorName) {
  const filename = `Reversal-Receipt-${distributorName.replace(/\s+/g, '-')}.pdf`
  const file = new File([blob], filename, { type: 'application/pdf' })
  try {
    if (navigator.share) {
      await navigator.share({ files: [file], title: `Reversal Receipt — ${distributorName}` })
    } else {
      downloadBlob(blob, filename)
    }
  } catch (e) {
    if (e?.name !== 'AbortError') downloadBlob(blob, filename)
  }
}

export function saveReversalSlipFile(blob, distributorName) {
  const filename = `Reversal-Receipt-${distributorName.replace(/\s+/g, '-')}.pdf`
  downloadBlob(blob, filename)
}

function buildGrandTotalBillHTML(data) {
  const { distributor_name, distributor_location, distributor_phone, batches, generated_at } = data
  const date = format(new Date(generated_at || new Date()), 'dd MMM yyyy, hh:mm a')

  const sorted = batches.slice().sort((a, b) => new Date(a.allotted_at) - new Date(b.allotted_at))
  const grandQty = sorted.reduce((s, batch) => s + batch.books.reduce((bs, b) => bs + (b.qty || 1), 0), 0)
  // per-row discount, not the batch's — a take-back batch can draw books
  // from several original batches at different discount rates
  const grandTotal = sorted.reduce((sum, batch) => {
    return sum + batch.books.reduce((s, b) => s + +(+(b.unit_mrp || 0) * (1 - (b.discount_pct ?? batch.discount_pct ?? 0) / 100)).toFixed(2) * (b.qty || 1), 0)
  }, 0)
  const hasAnyPricing = sorted.some(batch => batch.books.some(b => (b.unit_mrp || 0) > 0))

  const batchSections = sorted.map((batch, bi) => {
    const batchDate = format(new Date(batch.allotted_at), 'dd MMM yyyy')
    const discPct = batch.discount_pct || 0
    const isReversal = !!batch.is_reversal
    const batchHasPrice = batch.books.some(b => (b.unit_mrp || 0) > 0)
    const batchOriginal = batch.books.reduce((s, b) => s + (b.unit_mrp || 0) * (b.qty || 1), 0)
    const batchFinal = batch.books.reduce((s, b) => s + +(+(b.unit_mrp || 0) * (1 - (b.discount_pct ?? discPct) / 100)).toFixed(2) * (b.qty || 1), 0)

    return `<div style="margin-bottom:20px">
      <div style="background:${isReversal ? '#fef2f2' : '#f7f7f7'};border-radius:6px;padding:8px 12px;margin-bottom:4px;display:flex;align-items:center;gap:10px">
        <span style="font-size:11px;font-weight:700;color:${isReversal ? '#dc2626' : '#bd0a0a'};text-transform:uppercase;letter-spacing:1px">${batchDate}</span>
        ${isReversal
          ? `<span style="font-size:10px;background:#dc2626;color:#fff;padding:2px 10px;border-radius:10px;font-weight:700">RETURNED${batch.multiSource ? ' · vs multiple batches' : batch.reversed_batch_at ? ` · vs ${format(new Date(batch.reversed_batch_at), 'dd MMM yy')}` : ''}</span>`
          : discPct > 0 ? `<span style="font-size:10px;background:#16a34a;color:#fff;padding:2px 10px;border-radius:10px;font-weight:700">${discPct}% off</span>` : ''}
      </div>
      ${batch.books.map((b, i) => allotmentBookRowHTML(b, i, discPct, isReversal)).join('')}
      ${batchHasPrice ? `<div style="display:flex;justify-content:flex-end;padding:6px 0 2px;margin-top:2px">
        <div style="text-align:right">
          ${discPct > 0 && !isReversal ? `<span style="font-size:11px;color:#aaa;text-decoration:line-through;margin-right:8px">₹${fmt(batchOriginal)}</span>` : ''}
          <span style="font-size:13px;font-weight:700;color:#555">Subtotal: <span style="color:${isReversal ? '#dc2626' : '#bd0a0a'}">${isReversal ? '−' : ''}₹${fmt(Math.abs(batchFinal))}</span></span>
        </div>
      </div>` : ''}
    </div>${bi < sorted.length - 1 ? RULER : ''}`
  }).join('')

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top">Generated</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Distributor</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_name}</td></tr>
      ${distributor_location ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Location</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_location}</td></tr>` : ''}
      ${distributor_phone ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Phone</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_phone}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Summary</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${sorted.length} batch${sorted.length !== 1 ? 'es' : ''} · ${grandQty} copies</td></tr>
    </table>
    ${RULER}
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#bd0a0a;margin-bottom:8px">All Dispatches</div>
    <div>${batchSections}</div>
    <div style="border-top:2px solid #1a1a1a;margin-top:16px"></div>
    ${hasAnyPricing ? `
    <div style="padding:10px 0 4px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Grand Total</span>
        <span style="font-size:26px;font-weight:800;color:#bd0a0a">₹${fmt(Math.round(grandTotal))}</span>
      </div>
    </div>
    <div style="border-top:2px solid #1a1a1a"></div>
    ` : `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0">
      <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#888">Total Copies</span>
      <span style="font-size:26px;font-weight:800;color:#bd0a0a">${grandQty}</span>
    </div>
    <div style="border-top:2px solid #1a1a1a"></div>
    `}
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Champion Square Notes</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">For queries, contact Champion Square.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Grand Total Bill — Champion Square', 'GRAND TOTAL BILL', body)
}

export async function generateGrandTotalBillBlob(data) {
  return generatePDFFromHTML(buildGrandTotalBillHTML(data))
}

export async function downloadGrandTotalBill(blob, distributorName) {
  const filename = `Grand-Bill-${distributorName.replace(/\s+/g, '-')}.pdf`
  const file = new File([blob], filename, { type: 'application/pdf' })
  try {
    if (navigator.share) {
      await navigator.share({ files: [file], title: `Grand Total Bill — ${distributorName}` })
    } else {
      downloadBlob(blob, filename)
    }
  } catch (e) {
    if (e?.name !== 'AbortError') downloadBlob(blob, filename)
  }
}

export function saveGrandBillFile(blob, distributorName) {
  const filename = `Grand-Bill-${distributorName.replace(/\s+/g, '-')}.pdf`
  downloadBlob(blob, filename)
}

function ledgerRowHTML(t, balance) {
  const dateStr = format(new Date(t.at), 'dd.MM.yyyy')
  if (t.type === 'payment') {
    return `<tr style="background:#f0fdf4;border-bottom:1px solid #e5f7ea">
      <td style="padding:8px 6px;font-size:11px;color:#1a1a1a">${dateStr}</td>
      <td style="padding:8px 6px;font-size:11px;font-weight:700;color:#16a34a">Payment</td>
      <td style="padding:8px 6px;font-size:11px;font-weight:700;color:#16a34a">Cash A/c</td>
      <td style="padding:8px 6px;text-align:right;font-size:11px;font-weight:700;color:#16a34a">${fmt(t.amount)}</td>
      <td style="padding:8px 6px;text-align:right;font-size:11px;color:#ccc">—</td>
      <td style="padding:8px 6px;text-align:right;font-size:11px;font-weight:700;color:#1a1a1a">${fmt(Math.abs(balance))}</td>
    </tr>`
  }
  const isReturn = t.type === 'return'
  return `<tr style="border-bottom:1px solid #f0f0f0">
    <td style="padding:8px 6px;font-size:11px;color:#1a1a1a">${dateStr}</td>
    <td style="padding:8px 6px;font-size:11px;color:#1a1a1a">${isReturn ? 'Credit Note' : 'Purchase Invoice'}</td>
    <td style="padding:8px 6px;font-size:11px;color:#1a1a1a">${isReturn ? 'Local Purchase Return' : 'Local Purchase'}</td>
    <td style="padding:8px 6px;text-align:right;font-size:11px;font-weight:700;color:${isReturn ? '#dc2626' : '#ccc'}">${isReturn ? fmt(Math.abs(t.value)) : '—'}</td>
    <td style="padding:8px 6px;text-align:right;font-size:11px;font-weight:700;color:${isReturn ? '#ccc' : '#bd0a0a'}">${isReturn ? '—' : fmt(t.value)}</td>
    <td style="padding:8px 6px;text-align:right;font-size:11px;font-weight:700;color:#1a1a1a">${fmt(Math.abs(balance))}</td>
  </tr>`
}

function buildLedgerHTML(data) {
  const { distributor_name, distributor_location, distributor_phone, transactions, generated_at } = data
  const date = format(new Date(generated_at || new Date()), 'dd MMM yyyy, hh:mm a')

  const sortedAsc = transactions.slice().sort((a, b) => new Date(a.at) - new Date(b.at))
  let balance = 0
  const rows = sortedAsc.map(t => {
    balance += t.type === 'payment' ? -t.amount : t.value
    return ledgerRowHTML(t, balance)
  }).join('')

  const totalBooksGiven = sortedAsc.filter(t => t.type === 'issue').reduce((s, t) => s + t.qty, 0)
  const totalBooksReturned = sortedAsc.filter(t => t.type === 'return').reduce((s, t) => s + t.qty, 0)
  const totalBooks = totalBooksGiven - totalBooksReturned
  const totalReceived = sortedAsc.filter(t => t.type === 'payment').reduce((s, t) => s + t.amount, 0)
  const outstanding = balance

  const summaryCard = (label, value, color) => `
    <div style="flex:1;background:#f7f7f7;border-radius:8px;padding:12px;text-align:center">
      <div style="font-size:18px;font-weight:800;color:${color}">${value}</div>
      <div style="font-size:9px;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px">${label}</div>
    </div>`

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top">Generated</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Distributor</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_name}</td></tr>
      ${distributor_location ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Location</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_location}</td></tr>` : ''}
      ${distributor_phone ? `<tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Phone</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${distributor_phone}</td></tr>` : ''}
    </table>
    ${RULER}
    <div style="font-size:13px;font-weight:800;text-align:center;color:#1a1a1a;margin-bottom:10px">New Invoice</div>
    <table style="width:100%;border-collapse:collapse">
      <thead>
        <tr style="border-bottom:2px solid #1a1a1a">
          <th style="padding:6px;text-align:left;font-size:9px;color:#888;text-transform:uppercase">(A) Date</th>
          <th style="padding:6px;text-align:left;font-size:9px;color:#888;text-transform:uppercase">(B) Voucher Type</th>
          <th style="padding:6px;text-align:left;font-size:9px;color:#888;text-transform:uppercase">(C) Particulars</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">(D) To Pay (Dr)</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">(E) To Receive (Cr)</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">(F) Balance</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="6" style="padding:20px;text-align:center;font-size:11px;color:#aaa">No transactions yet</td></tr>`}</tbody>
    </table>
    <div style="border-top:2px solid #1a1a1a;margin-top:16px"></div>
    <div style="display:flex;gap:10px;margin:16px 0 4px">
      ${summaryCard('Total Books', totalBooks, '#1a1a1a')}
      ${summaryCard('Total Received', `₹${fmt(totalReceived)}`, '#16a34a')}
      ${summaryCard('Total Outstanding', `₹${fmt(Math.abs(outstanding))}`, '#bd0a0a')}
    </div>
    <div style="border-top:2px solid #1a1a1a"></div>
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Champion Square Notes</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">For queries, contact Champion Square.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Distributor Ledger — Champion Square', 'LEDGER STATEMENT', body)
}

export async function generateLedgerPdfBlob(data) {
  return generatePDFFromHTML(buildLedgerHTML(data))
}

export function downloadLedgerPdf(blob, distributorName) {
  const filename = `Ledger-${distributorName.replace(/\s+/g, '-')}.pdf`
  downloadBlob(blob, filename)
}

function stockRowHTML(s, i) {
  const b = s.books || {}
  const lvl = [b.exam_level, b.unit, b.part].filter(Boolean).join(' › ')
  const meta = [b.medium, b.category].filter(Boolean).join(' · ')
  const isOut = s.available_qty === 0
  const isLow = !isOut && s.available_qty <= s.low_stock_threshold
  const statusColor = isOut ? '#dc2626' : isLow ? '#d97706' : '#16a34a'
  const statusLabel = isOut ? 'OUT' : isLow ? 'LOW' : 'OK'
  return `<tr style="border-bottom:1px solid #f0f0f0">
    <td style="padding:8px 6px;font-size:10px;color:#bbb;vertical-align:top">${i + 1}</td>
    <td style="padding:8px 6px;vertical-align:top">
      <div style="font-size:12px;font-weight:600;color:#1a1a1a;line-height:1.3">${b.title || '—'}</div>
      ${lvl ? `<div style="font-size:9px;color:#aaa;margin-top:1px">${lvl}</div>` : ''}
      ${meta ? `<div style="font-size:9px;color:#aaa;margin-top:1px;text-transform:capitalize">${meta}</div>` : ''}
    </td>
    <td style="padding:8px 6px;text-align:right;font-size:12px;font-weight:700;color:${statusColor};vertical-align:top">${s.available_qty}</td>
    <td style="padding:8px 6px;text-align:right;font-size:11px;color:#555;vertical-align:top">${s.total_qty}</td>
    <td style="padding:8px 6px;text-align:right;vertical-align:top"><span style="font-size:9px;font-weight:700;color:${statusColor}">${statusLabel}</span></td>
  </tr>`
}

function buildStockReportHTML(stock) {
  const date = format(new Date(), 'dd MMM yyyy, hh:mm a')
  const sorted = stock.slice().sort((a, b) => (a.books?.title || '').localeCompare(b.books?.title || ''))
  const totalAvailable = sorted.reduce((s, r) => s + (r.available_qty || 0), 0)
  const totalReceived = sorted.reduce((s, r) => s + (r.total_qty || 0), 0)
  const lowCount = sorted.filter(r => r.available_qty > 0 && r.available_qty <= r.low_stock_threshold).length
  const outCount = sorted.filter(r => r.available_qty === 0).length

  const summaryCard = (label, value, color) => `
    <div style="flex:1;background:#f7f7f7;border-radius:8px;padding:12px;text-align:center">
      <div style="font-size:20px;font-weight:800;color:${color}">${value}</div>
      <div style="font-size:9px;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px">${label}</div>
    </div>`

  const body = `
  <div style="padding:36px 48px 0;flex:1">
    <table style="width:100%;border-collapse:collapse;margin-bottom:0">
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:140px;vertical-align:top">Generated</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${date}</td></tr>
      <tr><td style="padding:6px 0;color:#999;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;vertical-align:top">Books Tracked</td>
          <td style="padding:6px 0;font-size:13px;font-weight:600;color:#1a1a1a">${sorted.length}</td></tr>
    </table>
    ${RULER}
    <div style="display:flex;gap:10px;margin-bottom:20px">
      ${summaryCard('Available', totalAvailable, '#16a34a')}
      ${summaryCard('Total Received', totalReceived, '#1a1a1a')}
      ${summaryCard('Low Stock', lowCount, '#d97706')}
      ${summaryCard('Out of Stock', outCount, '#dc2626')}
    </div>
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#bd0a0a;margin-bottom:8px">Full Stock Details</div>
    <table style="width:100%;border-collapse:collapse">
      <thead>
        <tr style="border-bottom:2px solid #1a1a1a">
          <th style="padding:6px;text-align:left;font-size:9px;color:#888;text-transform:uppercase">#</th>
          <th style="padding:6px;text-align:left;font-size:9px;color:#888;text-transform:uppercase">Book</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">Available</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">Total</th>
          <th style="padding:6px;text-align:right;font-size:9px;color:#888;text-transform:uppercase">Status</th>
        </tr>
      </thead>
      <tbody>${sorted.map(stockRowHTML).join('')}</tbody>
    </table>
  </div>
  <div style="padding:28px 48px 36px;text-align:center">
    ${RULER}
    <div style="font-size:15px;font-weight:700;color:#1a1a1a;margin-bottom:6px">Champion Square Notes</div>
    <div style="font-size:10px;color:#aaa;margin-bottom:6px">Internal stock report — not for distribution.</div>
    <div style="font-size:10px;font-weight:700;color:#bd0a0a;letter-spacing:1px">Excellence · Experience · Trust</div>
  </div>`

  return pageShell('Stock Report — Champion Square', 'STOCK REPORT', body)
}

export async function generateStockReportBlob(stock) {
  return generatePDFFromHTML(buildStockReportHTML(stock))
}

export function downloadStockReport(blob) {
  const filename = `Stock-Report-${format(new Date(), 'dd-MMM-yyyy-HHmm')}.pdf`
  downloadBlob(blob, filename)
}
