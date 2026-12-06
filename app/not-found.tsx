import Link from "next/link";
import { SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <main className="standalone-state">
      <div className="empty-state route-state">
        <SearchX size={30} aria-hidden="true" />
        <h1>Page not found</h1>
        <p>The screen may have moved, or it may not be enabled for your workspace.</p>
        <Link className="button" href="/apps">Open app directory</Link>
      </div>
    </main>
  );
}
