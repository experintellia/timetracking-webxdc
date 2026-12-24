import { DateTime } from "luxon";
// taken from https://blog.logrocket.com/react-suspense-data-fetching/#how-to-use-suspense
/** convert promise to suspend */
export function wrapPromise<T>(promise: Promise<T>) {
  let status = "pending";
  let response: T;

  const suspender = promise.then(
    (res) => {
      status = "success";
      response = res;
    },
    (err) => {
      status = "error";
      response = err;
    },
  );
  const read = () => {
    switch (status) {
      case "pending":
        throw suspender;
      case "error":
        throw response;
      default:
        return response;
    }
  };

  return { read };
}

/** Value of a `datetime-local` input. */
export const dateTimeToInputDateString = (time: DateTime) =>
  time.toFormat("yyyy-MM-dd'T'HH:mm");

/** Reads the value of a `datetime-local` input, also right on days when the clocks change. */
export const inputDateStringToDateTime = (value: string) =>
  DateTime.fromISO(value);

/** "1 h 05 min", or seconds while it is shorter than a minute. */
export function formatDuration(ms: number): string {
  if (ms < 60_000) return `${Math.max(0, Math.floor(ms / 1000))} s`;
  const minutes = Math.floor(ms / 60_000);
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** "1:05:09", for a running timer. */
export function formatTimer(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/** Up to three common durations that are shorter than the given one. */
export const quickDurations = (ms: number): number[] =>
  [3, 5, 10, 15, 30, 60, 120, 240]
    .map((minutes) => minutes * 60_000)
    .filter((duration) => duration < ms)
    .slice(-3);

/** built with `yarn build:web`, see the folder web */
export const isWebsite = import.meta.env.MODE === "web";
