
import { useState } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "firebase/auth";
import { useEffect } from "react";
import * as XLSX from "xlsx";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const firebaseReady = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

const firebaseApp = firebaseReady
  ? (getApps()[0] || initializeApp(firebaseConfig))
  : null;

const auth = firebaseApp ? getAuth(firebaseApp) : null;

type Row = Record<string, unknown>;

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, setUser);
  }, []);

  async function login() {
    setError("");
    if (!auth) {
      setError("Google Sign-In is not configured yet. Add the Firebase environment variables in Vercel and enable Google as a sign-in provider in Firebase.");
      return;
    }
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (e: any) {
      setError(e.message || "Google Sign-In failed.");
    }
  }

  async function uploadFile(file?: File) {
    if (!file) return;
    setError("");
    setReport("");

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json<Row>(sheet, {
        defval: null
      });

      if (!data.length) {
        throw new Error("This sheet is empty or has no readable data.");
      }

      setColumns(Object.keys(data[0]));
      setRows(data);
      setFileName(file.name);
    } catch (e: any) {
      setError(e.message || "Unable to read this file.");
    }
  }

  const profile = columns.map((column) => {
    const values = rows.map((row) => row[column]);
    const nonEmpty = values.filter(
      (v) => v !== null && v !== undefined && String(v).trim() !== ""
    );
    const numbers = nonEmpty.filter(
      (v) => typeof v === "number" ||
        (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)))
    );

    const unique = new Set(nonEmpty.map((v) => String(v))).size;
    const missing = rows.length - nonEmpty.length;

    return {
      column,
      inferredType: nonEmpty.length === 0
        ? "empty"
        : numbers.length / nonEmpty.length > 0.85
        ? "numeric"
        : nonEmpty.every((v) => !Number.isNaN(Date.parse(String(v))))
        ? "date-like"
        : "categorical/text",
      missing,
      missingPercent: Number((missing / rows.length * 100).toFixed(1)),
      uniqueValues: unique,
      sampleValues: nonEmpty.slice(0, 3).map(String)
    };
  });

  async function analyze() {
    if (!rows.length) {
      setError("Upload a CSV or Excel file first.");
      return;
    }

    setLoading(true);
    setError("");
    setReport("");

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName,
          rowCount: rows.length,
          columnCount: columns.length,
          profile,
          sampleRows: rows.slice(0, 12),
          columns
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Analysis failed.");
      }

      setReport(result.analysis);
    } catch (e: any) {
      setError(e.message || "Could not generate recommendations.");
    } finally {
      setLoading(false);
    }
  }

  function downloadReport() {
    const content =
      `AI-POWERED DATA ANALYTICS ADVISOR\nDataset: ${fileName}\nRows: ${rows.length}\nColumns: ${columns.length}\n\nDATA PROFILE\n${JSON.stringify(profile, null, 2)}\n\nAI ANALYSIS\n${report}`;

    const url = URL.createObjectURL(
      new Blob([content], { type: "text/plain;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "data-analytics-report.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="page">
      <header className="topbar">
        <div className="brand">✦ DataWise AI</div>
        <span className="tag">Analytics Advisor Lite</span>
        {user && (
          <button className="secondary small" onClick={() => auth && signOut(auth)}>
            Sign out
          </button>
        )}
      </header>

      <section className="hero">
        <p className="eyebrow">SMARTER DATA. BETTER DECISIONS.</p>
        <h1>Your data has a story.<br /><span>Let AI help you find it.</span></h1>
        <p className="intro">
          Upload a dataset to understand its quality, discover analytical
          opportunities, and receive AI-generated business recommendations.
        </p>
      </section>

      {error && <div className="error">{error}</div>}

      {!user ? (
        <section className="panel login-panel">
          <div className="symbol">✧</div>
          <h2>Welcome to DataWise</h2>
          <p>Sign in with Google to begin your data analysis.</p>
          <button className="primary" onClick={login}>Continue with Google</button>
          {!firebaseReady && (
            <p className="hint">
              Setup required: configure Firebase environment variables in Vercel
              before Google Sign-In can work.
            </p>
          )}
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">STEP 01</p>
                <h2>Upload your dataset</h2>
              </div>
              <span className="round-icon">↑</span>
            </div>
            <label className="dropzone">
              <span className="upload-icon">⇧</span>
              <strong>Choose a CSV or Excel file</strong>
              <span>Supported formats: .csv, .xlsx, .xls</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => uploadFile(e.target.files?.[0])}
              />
            </label>

            {rows.length > 0 && (
              <div className="file-summary">
                <div>
                  <strong>{fileName}</strong>
                  <p>{rows.length.toLocaleString()} rows · {columns.length} columns</p>
                </div>
                <span className="success">Ready</span>
              </div>
            )}
          </section>

          {rows.length > 0 && (
            <>
              <section className="stats">
                <div className="stat"><span>Total rows</span><strong>{rows.length.toLocaleString()}</strong></div>
                <div className="stat"><span>Total columns</span><strong>{columns.length}</strong></div>
                <div className="stat"><span>Missing cells</span><strong>{profile.reduce((sum, c) => sum + c.missing, 0).toLocaleString()}</strong></div>
              </section>

              <section className="panel">
                <p className="eyebrow">STEP 02</p>
                <h2>Dataset quality profile</h2>
                <p className="muted">Automatic column detection and missing-value checks.</p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Column</th><th>Detected type</th><th>Missing</th><th>Unique</th></tr>
                    </thead>
                    <tbody>
                      {profile.map((item) => (
                        <tr key={item.column}>
                          <td>{item.column}</td>
                          <td>{item.inferredType}</td>
                          <td>{item.missing} ({item.missingPercent}%)</td>
                          <td>{item.uniqueValues}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint">
                  AI receives the column profile and up to 12 sample rows.
                  Avoid uploading confidential or personally identifiable data.
                </p>
                <button className="primary" onClick={analyze} disabled={loading}>
                  {loading ? "Analyzing dataset…" : "✦ Generate AI recommendations"}
                </button>
              </section>
            </>
          )}

          {report && (
            <section className="panel report">
              <p className="eyebrow">STEP 03</p>
              <h2>Your AI analytics report</h2>
              <div className="report-content">{report}</div>
              <button className="secondary" onClick={downloadReport}>Download report</button>
            </section>
          )}
        </>
      )}

      <footer>DataWise AI · AI-Powered Data Analytics Advisor Lite</footer>
    </main>
  );
}
