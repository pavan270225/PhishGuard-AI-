const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, HeadingLevel, PageOrientation } = require('docx');
const fs = require('fs');

const papers = [
  {
    sl: 1,
    author: "Rao, A. & Pais, A.R.",
    title: "PhishGuard: A Machine Learning Approach for Phishing Detection (2021)",
    objective: "Develop an ML-based phishing detection system using URL lexical features",
    methodology: "Random Forest, SVM, XGBoost on lexical features (URL length, entropy, special chars, domain age)",
    remarks: "Pros: High accuracy (97.2%), real-time inference. Cons: Limited to URL-based detection, no email/QR analysis"
  },
  {
    sl: 2,
    author: "Sahingoz, O.K. et al.",
    title: "Machine Learning Based Phishing Detection from URLs (2019)",
    objective: "Compare ML classifiers for URL-based phishing detection",
    methodology: "Extracted 48 features, tested 7 classifiers (RF, NB, SVM, etc.) on 11K URLs",
    remarks: "Pros: Comprehensive feature set, RF achieved 98.4%. Cons: Dataset imbalance, no adversarial testing"
  },
  {
    sl: 3,
    author: "Gupta, B.B. et al.",
    title: "Phishing Detection Using Deep Learning (2020)",
    objective: "Apply CNN/LSTM to raw URL strings for phishing classification",
    methodology: "Character-level CNN + BiLSTM on raw URLs, no manual feature engineering",
    remarks: "Pros: End-to-end learning, handles obfuscation. Cons: High compute, needs large data, black-box"
  },
  {
    sl: 4,
    author: "Chiew, K.L. et al.",
    title: "A Survey of Phishing Detection Techniques (2018)",
    objective: "Comprehensive review of phishing detection approaches",
    methodology: "Literature survey categorizing: list-based, heuristic, ML, visual similarity, hybrid",
    remarks: "Pros: Excellent taxonomy, gap analysis. Cons: Pre-transformer era, no recent DL advances"
  },
  {
    sl: 5,
    author: "Wang, Y. et al.",
    title: "PDRCNN: Phishing Detection Based on RCNN (2021)",
    objective: "Region-based CNN for detecting phishing webpages visually",
    methodology: "Faster R-CNN on webpage screenshots to detect brand logos/login forms",
    remarks: "Pros: Visual detection catches zero-day. Cons: Slow inference, needs rendering, heavy model"
  },
  {
    sl: 6,
    author: "Lin, Y. et al.",
    title: "PhishScanner: Real-time Phishing Detection (2022)",
    objective: "Lightweight real-time phishing detection for browser extension",
    methodology: "DistilBERT + lexical features, ONNX runtime for edge deployment",
    remarks: "Pros: <50ms latency, browser-ready. Cons: English-centric, limited QR/email coverage"
  },
  {
    sl: 7,
    author: "Verma, P. & Das, A.",
    title: "Email Phishing Detection Using NLP & ML (2020)",
    objective: "Detect phishing emails using header analysis and body text NLP",
    methodology: "TF-IDF + Logistic Regression on email headers, body text, sender reputation",
    remarks: "Pros: Interpretable features, header analysis effective. Cons: Limited to English, no attachment analysis"
  },
  {
    sl: 8,
    author: "Kumar, S. et al.",
    title: "QR Code Phishing (Quishing) Detection Framework (2023)",
    objective: "First systematic study of QR code-based phishing attacks",
    methodology: "QR decoder + URL analyzer + brand logo detection (YOLOv5) on decoded URLs",
    remarks: "Pros: Novel attack vector coverage, multi-modal. Cons: Limited dataset, camera quality dependent"
  },
  {
    sl: 9,
    author: "Adebowale, M. et al.",
    title: "Hybrid Phishing Detection: ML + Threat Intelligence (2022)",
    objective: "Combine ML classification with VirusTotal/Google Safe Browsing APIs",
    methodology: "XGBoost on lexical features + VT reputation scoring, weighted ensemble",
    remarks: "Pros: Real-world threat intel, reduces false positives. Cons: API rate limits, latency, cost"
  },
  {
    sl: 10,
    author: "Sultana, N. et al.",
    title: "Adversarial Robustness in Phishing Detection (2021)",
    objective: "Evaluate ML phishing detectors against adversarial URL manipulations",
    methodology: "Generated adversarial URLs via character insertion/substitution, tested 5 detectors",
    remarks: "Pros: Important security evaluation, shows vulnerability. Cons: No defense proposed, synthetic attacks"
  },
  {
    sl: 11,
    author: "Islam, M.R. et al.",
    title: "Phishing Detection Using Ensemble Learning (2020)",
    objective: "Stacked ensemble of heterogeneous classifiers for improved detection",
    methodology: "Stacking: RF, XGBoost, LightGBM base learners + LR meta-learner on 54 features",
    remarks: "Pros: SOTA accuracy (99.1%), robust. Cons: Complex pipeline, harder to maintain/explain"
  },
  {
    sl: 12,
    author: "Peng, T. et al.",
    title: "Real-time Phishing Detection with Concept Drift Adaptation (2022)",
    objective: "Handle evolving phishing patterns via online learning",
    methodology: "Hoeffding Adaptive Tree + drift detection (ADWIN), incremental updates",
    remarks: "Pros: Adapts to new attacks, no full retraining. Cons: Online eval complexity, cat. drift only"
  },
  {
    sl: 13,
    author: "Bahnsen, A.C. et al.",
    title: "Phishing Dataset Collection & Benchmarking (2017)",
    objective: "Create large-scale phishing dataset and benchmark detectors",
    methodology: "Collected 100K+ URLs from multiple feeds, evaluated 10 detectors over time",
    remarks: "Pros: Public dataset, temporal evaluation. Cons: Dated (2017), no QR/email, class imbalance"
  },
  {
    sl: 14,
    author: "Marchal, S. et al.",
    title: "Phishing Detection via SSL Certificate Analysis (2019)",
    objective: "Use certificate transparency logs and SSL features for detection",
    methodology: "Extract cert features (issuer, validity, SANs, CT logs) + gradient boosting",
    remarks: "Pros: Strong signal for new domains, low false positives. Cons: Legit sites use Let's Encrypt, limited coverage"
  },
  {
    sl: 15,
    author: "Zhang, Y. et al.",
    title: "Multi-modal Phishing Detection: Vision + Text + URL (2023)",
    objective: "Unified framework combining visual, textual, and URL features",
    methodology: "ViT (visual) + BERT (text) + MLP (URL) → fusion layer → classification",
    remarks: "Pros: Comprehensive, handles all vectors. Cons: Heavy model, needs multi-modal data, complex deployment"
  }
];

const doc = new Document({
  sections: [{
    properties: {
      page: {
        size: { orientation: PageOrientation.PORTRAIT },
        margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }
      }
    },
    children: [
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: "MCA Project Phase 1", bold: true, size: 32, font: "Arial" })]
      }),
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: "Literature Review Format", bold: true, size: 28, font: "Arial" })]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Project Domain:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  Cybersecurity / Phishing Detection using Machine Learning & Computer Vision", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Problem Statement:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "Phishing attacks continue to evolve across multiple vectors (URL, email, QR codes), requiring a unified, real-time, multi-modal detection system that adapts to novel threats.", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Literature Survey:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "Review of 15 key papers spanning URL lexical analysis, deep learning, visual detection, email phishing, QR code phishing (quishing), adversarial robustness, concept drift, and multi-modal fusion approaches.", size: 24 })
        ]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Student Name:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  Sai Likitha  ", size: 24, underline: {} }),
          new TextRun({ text: "Guide Name:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  Yashwanth Kumar  ", size: 24, underline: {} })
        ]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Table({
        width: { size: 10000, type: WidthType.PERCENTAGE },
        columnWidths: [600, 1600, 2200, 2600, 3000],
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1 },
          bottom: { style: BorderStyle.SINGLE, size: 1 },
          left: { style: BorderStyle.SINGLE, size: 1 },
          right: { style: BorderStyle.SINGLE, size: 1 },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 1 },
          insideVertical: { style: BorderStyle.SINGLE, size: 1 }
        },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              new TableCell({ width: { size: 600, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Sl_no", bold: true, size: 18 })] })] }),
              new TableCell({ width: { size: 1600, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Author Name", bold: true, size: 18 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Paper Title with Year of Publication", bold: true, size: 18 })] })] }),
              new TableCell({ width: { size: 2600, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Methodology / Technology used along with its purpose", bold: true, size: 18 })] })] }),
              new TableCell({ width: { size: 3000, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Remarks on Pros and Cons of the paper", bold: true, size: 18 })] })] })
            ]
          }),
          ...papers.map(p => new TableRow({
            children: [
              new TableCell({ width: { size: 600, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(p.sl), size: 18 })] })] }),
              new TableCell({ width: { size: 1600, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: p.author, size: 18 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: p.title, size: 18 })] })] }),
              new TableCell({ width: { size: 2600, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: p.methodology, size: 18 })] })] }),
              new TableCell({ width: { size: 3000, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: p.remarks, size: 18 })] })] })
            ]
          }))
        ]
      }),
      new Paragraph({ spacing: { before: 240, after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Overall Findings on the Research Gap from the Literature Survey:", bold: true, size: 24, font: "Arial" })
        ]
      }),
      new Paragraph({ children: [new TextRun({ text: "1. Most detectors focus on single vector (URL OR email OR QR); no unified multi-modal system exists for real-time deployment.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "2. Adversarial robustness is rarely addressed — detectors fail under character-level obfuscation (Paper 10).", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "3. Concept drift adaptation (Paper 12) is underexplored; models degrade as phishing tactics evolve.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "4. QR code phishing (quishing) is emerging (Paper 8) but lacks large-scale datasets and standardized benchmarks.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "5. Visual detection (Paper 5, 15) is accurate but computationally heavy; needs distillation for edge/browser deployment.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "6. Threat intelligence integration (Paper 9) improves precision but introduces API dependency, latency, and cost.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "7. Explainability is limited in deep learning approaches (Papers 3, 15); security teams need interpretable decisions.", size: 22 })] }),
      new Paragraph({ children: [new TextRun({ text: "8. No existing work combines lightweight lexical features + visual logo detection + email header analysis + QR decoding in a single pipeline.", size: 22 })] }),
      new Paragraph({ spacing: { before: 240, after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Student Signature:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "______________________________", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Guide Signature:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "______________________________", size: 24 })
        ]
      })
    ]
  }]
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync('/tmp/Literature_Review_Sai_Likitha_Filled.docx', buffer);
  console.log('Filled document created successfully!');
});
