import { LogButton } from "../components/ActivityForm.tsx";
import { FeedList } from "../components/Feed.tsx";
import { useMe } from "../lib/auth.tsx";

export function Feed() {
  const me = useMe();
  return (
    <main className="page container feed-page">
      <div className="page-head">
        <div>
          <h1>Feed</h1>
          <p>Every pilot's latest flights, newest first.</p>
        </div>
        <LogButton />
      </div>
      <FeedList unit={me.unit} />
    </main>
  );
}
