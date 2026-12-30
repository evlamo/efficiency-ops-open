import { type Day, dayOf, formatDay } from "../../core/days.ts";
import { useApp } from "../app-context.ts";

/** Writes a day as "Tue, Dec 29", and with its year when that is not this year. */
export function useDayText(): (day: Day) => string {
  const { today } = useApp();
  return (day) => {
    const isThisYear = day.slice(0, 4) === today.slice(0, 4);
    return isThisYear ? formatDay(day) : `${formatDay(day)}, ${day.slice(0, 4)}`;
  };
}

/** Never breaks a line inside a day such as "Tue, Dec 29, 2027", or between an amount and "a year". */
export const keepDays = (text: string) =>
  text
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (?=\d)/g, "$1\u00a0")
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (?=[A-Z])/g, "$1,\u00a0")
    .replace(/(\u00a0\d{1,2}), (?=\d{4}\b)/g, "$1,\u00a0")
    .replace(/(\d) a (?=(day|week|month|year)\b)/g, "$1\u00a0a\u00a0");

/** The day and the time of a moment on the clocks of the company, such as "3:04 PM". */
export function useMomentParts(): (moment: string) => { day: Day; time: string } {
  const { timeZone } = useApp().company;
  const clock = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return (moment) => {
    const date = new Date(moment);
    return { day: dayOf(date, timeZone), time: clock.format(date) };
  };
}
