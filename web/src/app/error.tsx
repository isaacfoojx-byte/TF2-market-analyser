"use client";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="not-found">
      <h1>Prices did not load</h1>
      <p>The price database could not be reached. Wait a moment, then try again.</p>
      <button type="button" className="button" onClick={() => retry()}>Try again</button>
    </main>
  );
}
