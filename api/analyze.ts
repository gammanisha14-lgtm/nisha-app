
export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Use POST for analysis." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  if (!apiKey) {
    return res.status(500).json({
      error: "Gemini is not configured. Add GEMINI_API_KEY in Vercel Environment Variables."
    });
  }

  try {
    const body = req.body || {};
    const profile = Array.isArray(body.profile) ? body.profile : [];
    const sampleRows = Array.isArray(body.sampleRows) ? body.sampleRows : [];
    const columns = Array.isArray(body.columns) ? body.columns : [];

    if (!profile.length || !sampleRows.length) {
      return res.status(400).json({
        error: "Upload a valid dataset with column headers and data."
      });
    }

    if (JSON.stringify(body).length > 60000) {
      return res.status(413).json({
        error: "The analysis request is too large. Try a smaller dataset."
      });
    }

    const prompt = `
You are an experienced data analytics consultant helping a business student.

Analyze the dataset information below and produce a useful, dataset-specific report.

DATASET NAME: ${String(body.fileName || "Uploaded dataset").slice(0, 200)}
ROW COUNT: ${Number(body.rowCount) || 0}
COLUMN COUNT: ${Number(body.columnCount) || columns.length}

COLUMN PROFILE:
${JSON.stringify(profile)}

SAMPLE ROWS (these are examples, not the complete dataset):
${JSON.stringify(sampleRows)}

Write the report using these headings:

1. EXECUTIVE SUMMARY
Explain what this dataset appears to contain. Clearly distinguish evidence from assumptions.

2. DATA QUALITY AND PREPROCESSING
Identify missing values, possible duplicates, inconsistent formats, suspicious values, and type issues visible from the supplied information. Recommend practical cleaning steps. Do not claim to have checked issues that cannot be verified from the sample.

3. POSSIBLE ANALYTICAL OBJECTIVES
Suggest several realistic analytical questions specifically relevant to these columns. For each, identify the likely target variable, if one is appropriate, and the input variables. If a target cannot be established, say so.

4. RECOMMENDED METHODS AND ALGORITHMS
Rank suitable methods for each objective. Consider appropriate statistical techniques and machine-learning options, including regression, classification, clustering, forecasting, anomaly detection, association analysis, or simpler statistical summaries where suitable. Do not force an algorithm onto a problem that does not need one. Explain why each method fits, its prerequisites, and its limitations. Do not claim you trained or tested a model.

5. BUSINESS APPLICATIONS
Explain practical decisions and potential business value supported by the available data. Avoid invented numerical results or guaranteed outcomes.

6. LIMITATIONS AND NEXT STEPS
Discuss sample limitations, possible bias, privacy considerations, validation requirements, and what additional data might improve the analysis.

7. FINAL RECOMMENDATION
Choose the best first analytical objective for this dataset and explain why.

Be specific to the supplied column names and sample values. Do not invent columns, correlations, model accuracy, statistical significance, or business results. If the dataset is ambiguous, explain the uncertainty. Format the answer with clear headings and readable bullet points.
`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 5000
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", result);
      return res.status(502).json({
        error: "Gemini could not complete the analysis. Check your API key, model access, and API quota."
      });
    }

    const analysis = result?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part.text || "")
      .join("\n")
      .trim();

    if (!analysis) {
      return res.status(502).json({
        error: "Gemini returned no report. Please try again."
      });
    }

    return res.status(200).json({ analysis });
  } catch (error) {
    console.error("Analysis error:", error);
    return res.status(500).json({
      error: "An unexpected error occurred during analysis."
    });
  }
}
