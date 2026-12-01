const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const days = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/**
 * A Notification's age: "just now", "5 min ago", "3 hours ago", "yesterday",
 * "4 days ago", then a date ("3 Nov") after a week.
 */
export function formatInboxTime(iso: string, now = Date.now()) {
  const then = new Date(iso).getTime();
  const age = now - then;

  if (age < MINUTE) return "just now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) {
    const hours = Math.floor(age / HOUR);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  if (age < 7 * DAY) return days.format(-Math.floor(age / DAY), "day");
  return new Date(then).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}
