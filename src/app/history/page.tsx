import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { historyLogin, sessionOwner } from "../../lib/account";
import { Navbar } from "../navbar";
import { HistoryList } from "./history-list";

export default async function HistoryPage() {
  const owner = sessionOwner(await auth());
  if (!owner) redirect(historyLogin);
  return <><Navbar/><main className="frame historyPage">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1>Scan History</h1>
      <a className="action primary" href="/dashboard">New scan</a>
    </div>
    <p className="muted mt-2 mb-7 text-sm">Saved summaries only. Your code and environment values stay out of history.</p>
    <HistoryList owner={owner}/>
  </main></>;
}
