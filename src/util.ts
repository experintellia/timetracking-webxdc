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

// https://stackoverflow.com/a/13440842/7655232
export function arrayMin(arr: number[]) {
  var len = arr.length,
    min = Infinity;
  while (len--) {
    if (arr[len] < min) {
      min = arr[len];
    }
  }
  return min;
}

/** Value of a `datetime-local` input. */
export const dateTimeToInputDateString = (time: DateTime) =>
  time.toFormat("yyyy-MM-dd'T'HH:mm");

/** Reads the value of a `datetime-local` input, also right on days when the clocks change. */
export const inputDateStringToDateTime = (value: string) =>
  DateTime.fromISO(value);
