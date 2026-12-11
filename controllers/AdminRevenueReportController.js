import { deflateRawSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import { getAdminRevenueReportData } from '../services/AdminRevenueReportService.js';

const money = (amount, currency = 'INR') =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount || 0);
const dateLabel = (date) =>
    new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
    }).format(date);
const safeFilenameDate = (value) => value.replaceAll('-', '');

const pdfEscape = (value) =>
    String(value ?? '')
        .normalize('NFKD')
        .replace(/[^\x20-\x7E]/g, '?')
        .replaceAll('\\', '\\\\')
        .replaceAll('(', '\\(')
        .replaceAll(')', '\\)');
const makePdf = (report) => {
    const lines = [
        'SCISS BARBER',
        'Successful Revenue Report',
        `Date range: ${report.range.from} to ${report.range.to} (Asia/Kolkata)`,
        `Total successful revenue: ${money(report.summary.revenue)}`,
        `Successful payments: ${report.summary.paymentCount}`,
        `Razorpay: ${money(report.summary.methods.RAZORPAY.revenue)} (${report.summary.methods.RAZORPAY.paymentCount} payments)`,
        `Wallet: ${money(report.summary.methods.WALLET.revenue)} (${report.summary.methods.WALLET.paymentCount} payments)`,
        '',
        'Payment Details',
        '',
    ];
    if (!report.payments.length)
        lines.push('No successful payments were found for this date range.');
    report.payments.forEach((payment) => {
        const serviceText =
            (payment.services || [])
                .map(
                    (service) =>
                        `${service.name || 'Service'} (${money(service.price, payment.currency)}, ${service.duration ?? '-'} min)`
                )
                .join(', ') || 'Service details unavailable';
        lines.push(
            `Payment: ${payment.paymentId} | ${payment.method} | ${money(payment.amount, payment.currency)}`
        );
        lines.push(
            `Date: ${dateLabel(payment.paymentDate)} | Booking: ${payment.bookingToken || payment.bookingId || 'Unavailable'}`
        );
        lines.push(
            `Customer: ${payment.customerName || 'Walk-in customer'} | Email: ${payment.customerEmail || '-'} | Phone: ${payment.customerPhone || '-'}`
        );
        lines.push(`Services: ${serviceText}`, '');
    });
    lines.push(`Generated: ${dateLabel(report.generatedAt)}`);
    const pages = [];
    for (let i = 0; i < lines.length; i += 48) pages.push(lines.slice(i, i + 48));
    const objects = [
        null,
        '<< /Type /Catalog /Pages 2 0 R >>',
        null,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    const pageRefs = [];
    pages.forEach((pageLines) => {
        const pageId = objects.length;
        const streamId = pageId + 1;
        pageRefs.push(`${pageId} 0 R`);
        const commands = ['BT', '/F1 9 Tf', '48 795 Td', '12 TL'];
        pageLines.forEach((line, index) =>
            commands.push(`${index ? 'T* ' : ''}(${pdfEscape(line)}) Tj`)
        );
        commands.push('ET');
        const stream = commands.join('\n');
        objects.push(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`
        );
        objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    });
    objects[2] = `<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pageRefs.length} >>`;
    let output = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [0];
    for (let id = 1; id < objects.length; id++) {
        offsets[id] = Buffer.byteLength(output, 'binary');
        output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(output, 'binary');
    output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objects.length; id++)
        output += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return Buffer.from(output, 'binary');
};

const xmlEscape = (value) =>
    String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
const columnName = (index) => {
    let name = '';
    for (let n = index + 1; n; n = Math.floor((n - 1) / 26))
        name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    return name;
};
const worksheetXml = (rows, widths, currencyCells = []) => {
    const data = rows
        .map(
            (row, rowIndex) =>
                `<row r="${rowIndex + 1}">${row
                    .map((value, colIndex) => {
                        const ref = `${columnName(colIndex)}${rowIndex + 1}`;
                        if (typeof value === 'number')
                            return `<c r="${ref}"${currencyCells.includes(ref) ? ' s="2"' : ''}><v>${value}</v></c>`;
                        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
                    })
                    .join('')}</row>`
        )
        .join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:${columnName(widths.length - 1)}${rows.length}"/></worksheet>`;
};
const crc32 = (buffer) => {
    let crc = -1;
    for (const byte of buffer) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
};
const makeZip = (entries) => {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const [name, content] of Object.entries(entries)) {
        const nameBytes = Buffer.from(name);
        const raw = Buffer.from(content);
        const compressed = deflateRawSync(raw);
        const crc = crc32(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(8, 6);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(compressed.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(nameBytes.length, 26);
        localParts.push(local, nameBytes, compressed);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(8, 8);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(nameBytes.length, 28);
        central.writeUInt32LE(offset, 42);
        centralParts.push(central, nameBytes);
        offset += local.length + nameBytes.length + compressed.length;
    }
    const centralDirectory = Buffer.concat(centralParts);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(entries).length, 8);
    end.writeUInt16LE(Object.keys(entries).length, 10);
    end.writeUInt32LE(centralDirectory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, centralDirectory, end]);
};
const makeExcel = (report) => {
    const summaryRows = [
        ['Metric', 'Value'],
        ['Report period', `${report.range.from} to ${report.range.to} (Asia/Kolkata)`],
        ['Total successful revenue', report.summary.revenue],
        ['Successful payment count', report.summary.paymentCount],
        ['Razorpay revenue', report.summary.methods.RAZORPAY.revenue],
        ['Razorpay payment count', report.summary.methods.RAZORPAY.paymentCount],
        ['Wallet revenue', report.summary.methods.WALLET.revenue],
        ['Wallet payment count', report.summary.methods.WALLET.paymentCount],
        ['Generated date', dateLabel(report.generatedAt)],
    ];
    const headers = [
        'Payment ID',
        'Booking ID',
        'Booking Token',
        'Customer Name',
        'Customer Email',
        'Customer Phone',
        'Method',
        'Amount',
        'Currency',
        'Payment Date',
        'Service Details',
    ];
    const detailRows = [
        headers,
        ...report.payments.map((payment) => [
            payment.paymentId,
            payment.bookingId,
            payment.bookingToken || '',
            payment.customerName || 'Walk-in customer',
            payment.customerEmail || '',
            payment.customerPhone || '',
            payment.method,
            payment.amount,
            payment.currency,
            dateLabel(payment.paymentDate),
            (payment.services || [])
                .map(
                    (service) =>
                        `${service.name || 'Service'} — ${money(service.price, payment.currency)} — ${service.duration ?? '-'} min`
                )
                .join('; ') || 'Service details unavailable',
        ]),
    ];
    const entries = {
        '[Content_Types].xml':
            '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        '_rels/.rels':
            '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml':
            '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Payment Details" sheetId="2" r:id="rId2"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
            '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        'xl/styles.xml':
            '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="₹#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF172033"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>',
        'xl/worksheets/sheet1.xml': worksheetXml(summaryRows, [30, 42], ['B3', 'B5', 'B7']),
        'xl/worksheets/sheet2.xml': worksheetXml(
            detailRows,
            [28, 28, 20, 24, 30, 18, 14, 16, 12, 23, 55],
            report.payments.map((_, index) => `H${index + 2}`)
        ),
    };
    // Apply a dark, bold header style to the first row of each worksheet.
    for (const path of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'])
        entries[path] = entries[path].replace(
            /<row r="1">([\s\S]*?)<\/row>/,
            (_, cells) => `<row r="1">${cells.replace(/<c /g, '<c s="1" ')}</row>`
        );
    return makeZip(entries);
};

const getReport = async (req) =>
    getAdminRevenueReportData({ from: req.query.from, to: req.query.to });

const getRevenueReportPdfController = async (req, res, next) => {
    try {
        const report = await getReport(req);
        const filename = `sciss-barber-revenue-${safeFilenameDate(report.range.from)}-${safeFilenameDate(report.range.to)}.pdf`;
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        });
        return res.send(makePdf(report));
    } catch (error) {
        next(error);
    }
};

const getRevenueReportExcelController = async (req, res, next) => {
    try {
        const report = await getReport(req);
        const filename = `sciss-barber-revenue-${safeFilenameDate(report.range.from)}-${safeFilenameDate(report.range.to)}.xlsx`;
        res.set({
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        });
        return res.send(makeExcel(report));
    } catch (error) {
        next(error);
    }
};

export { getRevenueReportPdfController, getRevenueReportExcelController };
