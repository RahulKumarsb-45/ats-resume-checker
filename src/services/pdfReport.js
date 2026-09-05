// Concept 5: Reporting (PDF) — turns a completed analysis into a downloadable PDF.
const PDFDocument = require('pdfkit');

function streamReport(res, job, result) {
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ats-report-${job.id}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).text('ATS Compatibility Report', { align: 'left' });
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#666').text(`Generated ${new Date().toLocaleString()}`);
  doc.moveDown(1);

  doc.fillColor('#000').fontSize(16).text(`Score: ${result.score} / 100`);
  doc.moveDown(0.8);

  doc.fontSize(13).text('Summary');
  doc.fontSize(11).fillColor('#333').text(result.summary || '-');
  doc.moveDown(0.8);

  section(doc, 'Matched Keywords', result.matched_keywords);
  section(doc, 'Missing Keywords', result.missing_keywords);
  section(doc, 'Formatting Issues', result.formatting_issues);
  section(doc, 'Suggestions', result.suggestions);

  doc.end();
}

function section(doc, title, items) {
  doc.fillColor('#000').fontSize(13).text(title);
  if (!items || items.length === 0) {
    doc.fontSize(11).fillColor('#333').text('None');
  } else {
    items.forEach((item) => doc.fontSize(11).fillColor('#333').text(`•  ${item}`));
  }
  doc.moveDown(0.8);
}

module.exports = { streamReport };
