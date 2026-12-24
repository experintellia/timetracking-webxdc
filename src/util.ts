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
