import { Hono } from "hono";
import { parseSports, pointsFor, SPORT_IDS } from "../../shared/sports.ts";
import { all, one } from "../db.ts";
import { type AppEnv, currentUser, HttpError, requireAuth } from "../lib/http.ts";
import { publicUser } from "../lib/types.ts";

const PAGE = 20;

interface FeedRow {
  id: number;
  user_id: number;
  source: string;
  external_id: string | null;
  sport: string;
  name: string | null;
  date: string;
  started_at: string | null;
  distance_m: number;
  moving_time_s: number | null;
  elevation_gain_m: number | null;
  notes: string | null;
  u_name: string;
  u_sports: string;
  u_photo: string | null;
  u_unit: "km" | "mi";
}

/**
 * Everyone's activities, newest first. Manual entries are always shown. Strava activities are
 * shown to others only when their owner opted in (Strava's API terms require explicit consent
 * to show one user's Strava data to other users); people always see their own.
 * When a manual entry looks like the same workout as a visible Strava activity, only the
 * Strava copy is listed (same rule as for counting: same day and sport, distance within 3%).
 */
export const feed = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", (c) => {
    const viewer = currentUser(c);
    const params: (string | number)[] = [viewer.id, viewer.id, ...SPORT_IDS];
    let where = "";
    const userFilter = c.req.query("user");
    if (userFilter) {
      const uid = Number(userFilter);
      if (!Number.isInteger(uid) || uid <= 0) throw new HttpError(404, "Not found");
      where += " AND a.user_id = ?";
      params.push(uid);
    }
    const before = c.req.query("before");
    if (before) {
      const m = before.match(/^(\d{4}-\d{2}-\d{2})~(\d+)$/);
      if (!m) throw new HttpError(400, "Invalid cursor");
      where += " AND (a.date < ? OR (a.date = ? AND a.id < ?))";
      params.push(m[1], m[1], Number(m[2]));
    }
    const rows = all<FeedRow>(
      `SELECT a.id, a.user_id, a.source, a.external_id, a.sport, a.name, a.date, a.started_at, a.distance_m,
              a.moving_time_s, a.elevation_gain_m, a.notes,
              u.name AS u_name, u.sports AS u_sports, u.photo_file AS u_photo, u.unit AS u_unit
       FROM activities a JOIN users u ON u.id = a.user_id
       WHERE (a.source = 'manual' OR u.strava_feed_consent = 1 OR a.user_id = ?)
         AND NOT (a.source = 'manual' AND a.not_duplicate = 0 AND EXISTS (
           SELECT 1 FROM activities s
           WHERE s.user_id = a.user_id AND s.source = 'strava' AND s.date = a.date AND s.sport = a.sport
             AND ABS(s.distance_m - a.distance_m) <= MAX(50, 0.03 * MAX(s.distance_m, a.distance_m))
             AND (u.strava_feed_consent = 1 OR a.user_id = ?)))
         AND a.sport IN (${SPORT_IDS.map(() => "?").join(",")})
         ${where}
       ORDER BY a.date DESC, a.id DESC
       LIMIT ${PAGE + 1}`,
      ...params,
    );
    const page = rows.slice(0, PAGE);
    const last = page.at(-1);
    const hiddenStrava = !viewer.strava_feed_consent &&
      Boolean(one("SELECT 1 FROM activities WHERE user_id = ? AND source = 'strava' LIMIT 1", viewer.id));

    return c.json({
      items: page.map((r) => {
        const sports = parseSports(r.u_sports);
        return {
          id: r.id,
          user: publicUser({ id: r.user_id, name: r.u_name, sports: r.u_sports, photo_file: r.u_photo, unit: r.u_unit }),
          isMine: r.user_id === viewer.id,
          source: r.source,
          sport: r.sport,
          name: r.name,
          date: r.date,
          startedAt: r.started_at,
          distanceM: r.distance_m,
          movingTimeS: r.moving_time_s,
          elevationGainM: r.sport === "cycling" ? r.elevation_gain_m : null,
          notes: r.source === "manual" ? r.notes : null,
          // Points only for sports the racer takes part in; other sports don't earn any.
          points: sports.includes(r.sport as never) ? pointsFor(r.sport, r.distance_m) : null,
          externalUrl: r.source === "strava" && r.external_id ? `https://www.strava.com/activities/${r.external_id}` : null,
        };
      }),
      nextCursor: rows.length > PAGE && last ? `${last.date}~${last.id}` : null,
      // Lets the viewer know their own Strava activities are hidden from everyone else.
      myStravaHidden: hiddenStrava,
    });
  });

