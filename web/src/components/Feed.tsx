import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatPoints, sportEmoji, sportLabel } from "../../../shared/sports.ts";
import { formatElevation, fromMeters, type Unit } from "../../../shared/units.ts";
import { api, ApiError, dataChanged, type FeedItem, type FeedPage } from "../lib/api.ts";
import { dist, formatDate } from "../lib/format.ts";
import { PoweredByStrava } from "./StravaBrand.tsx";
import { Avatar, Empty, ErrorBox, Loading } from "./ui.tsx";

function duration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Speed for rides, pace for runs and walks; nothing when there's no moving time. */
function tempo(item: FeedItem, unit: Unit): string | null {
  if (!item.movingTimeS) return null;
  const units = fromMeters(item.distanceM, unit);
  if (item.sport === "cycling") return `${(units / (item.movingTimeS / 3600)).toFixed(1)} ${unit}/h`;
  if (item.sport === "running" || item.sport === "walking") {
    const pace = item.movingTimeS / units;
    return `${Math.floor(pace / 60)}:${String(Math.round(pace % 60)).padStart(2, "0")} /${unit}`;
  }
  return null;
}

function relativeDay(date: string): string {
  const today = new Date().toLocaleDateString("en-CA");
  const yesterday = new Date(Date.now() - 86400_000).toLocaleDateString("en-CA");
  return date === today ? "Today" : date === yesterday ? "Yesterday" : formatDate(date);
}

function FeedCard({ item, unit }: { item: FeedItem; unit: Unit }) {
  const strava = item.source === "strava";
  const pace = tempo(item, unit);
  return (
    <article className="feed-card">
      <span className={`feed-source ${strava ? "strava" : "manual"}`} title={strava ? "Imported from Strava" : "Logged by hand"}>
        {strava ? "via Strava" : "✍️ Manual"}
      </span>
      <header className="feed-head">
        <Link to={`/people/${item.user.id}`} className="person">
          <Avatar user={item.user} size={40} />
          <span>
            <strong>{item.user.name}{item.isMine && <span className="faint"> (you)</span>}</strong>
            <span className="faint feed-when">{relativeDay(item.date)} · {sportEmoji(item.sport)} {sportLabel(item.sport)}</span>
          </span>
        </Link>
      </header>
      <h3 className="feed-title">{item.name || `${sportLabel(item.sport)}`}</h3>
      <dl className="feed-stats">
        <div><dt>Distance</dt><dd>{dist(item.distanceM, unit, 2)}</dd></div>
        {item.points !== null && <div><dt>Points</dt><dd>{formatPoints(item.points)}</dd></div>}
        {item.elevationGainM !== null && item.elevationGainM > 0 && <div><dt>Climb</dt><dd>⛰️ {formatElevation(item.elevationGainM, unit)}</dd></div>}
        {item.movingTimeS !== null && <div><dt>Time</dt><dd>{duration(item.movingTimeS)}</dd></div>}
        {pace && <div><dt>{item.sport === "cycling" ? "Speed" : "Pace"}</dt><dd>{pace}</dd></div>}
      </dl>
      {item.notes && <p className="feed-notes">{item.notes}</p>}
      {item.externalUrl && (
        <a className="view-on-strava" href={item.externalUrl} target="_blank" rel="noopener noreferrer">View on Strava</a>
      )}
    </article>
  );
}

/** Newest-first activity feed with "Load more". Pass `userId` to show one racer's activities. */
export function FeedList({ unit, userId, emptyText }: { unit: Unit; userId?: number; emptyText?: string }) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useCallback((before?: string | null) => {
    const q = new URLSearchParams();
    if (userId) q.set("user", String(userId));
    if (before) q.set("before", before);
    return api<FeedPage>(`/feed${q.size ? `?${q}` : ""}`);
  }, [userId]);

  const loadFirst = useCallback(async () => {
    setLoading(true);
    try {
      const page = await query();
      setItems(page.items);
      setCursor(page.nextCursor);
      setHidden(page.myStravaHidden);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load the feed");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    loadFirst();
    const on = () => loadFirst();
    dataChanged.addEventListener("change", on);
    return () => dataChanged.removeEventListener("change", on);
  }, [loadFirst]);

  async function loadMore() {
    if (!cursor) return;
    setMore(true);
    try {
      const page = await query(cursor);
      setItems((cur) => [...cur, ...page.items.filter((i) => !cur.some((c) => c.id === i.id))]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load more");
    } finally {
      setMore(false);
    }
  }

  if (loading && !items.length) return <Loading label="Checking the flight log…" />;
  if (error && !items.length) return <ErrorBox message={error} onRetry={loadFirst} />;

  return (
    <div className="stack">
      {hidden && !userId && (
        <div className="notice info">
          <span aria-hidden="true">🔒</span>
          <div>
            Your Strava activities are only visible to you. To share them here, turn on{" "}
            <Link to="/profile#tracking">“Show my Strava activities in the feed”</Link> in your profile.
          </div>
        </div>
      )}
      {items.length === 0 && <div className="card"><Empty title="No activities yet" emoji="🛫"><p>{emptyText ?? "Log an activity and it will appear here."}</p></Empty></div>}
      <div className="feed">
        {items.map((item) => <FeedCard key={item.id} item={item} unit={unit} />)}
      </div>
      {cursor && (
        <div style={{ textAlign: "center" }}>
          <button type="button" className="btn btn-secondary" onClick={loadMore} disabled={more}>{more ? "Loading…" : "Load more"}</button>
        </div>
      )}
      {items.some((i) => i.source === "strava") && <PoweredByStrava />}
    </div>
  );
}
