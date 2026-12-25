import { useState } from "react";
import { Page } from "../../components/Page";
import {
  getAccountLinks,
  linkAccount,
  setDocumentTitle,
  setNameAfterwards,
  useStore,
} from "../../store";
import { isWebsite } from "../../util";

export function OptionsPage() {
  const nameAfterwards = useStore((state) => state.nameAfterwards);

  const [hide_track_page_stats, internal_set_hide_track_page_stats] = useState(
    localStorage.getItem("hide_track_page_stats") === "true",
  );
  const setHideTrackPageStats = (value: boolean) => {
    localStorage.setItem("hide_track_page_stats", String(value));
    internal_set_hide_track_page_stats(value);
  };

  return (
    <Page title="Options">
      <Option
        title="Name tasks afterwards"
        hint="Instead of starting a timer, you say what you did when you are done. This applies to you on all your devices."
        checked={nameAfterwards}
        onChange={() => setNameAfterwards(!nameAfterwards)}
      />
      <Option
        title="Hide the totals"
        hint="Leaves out the time of today and this week on Track, only on this device."
        checked={hide_track_page_stats}
        onChange={() => setHideTrackPageStats(!hide_track_page_stats)}
      />
      {!isWebsite && (
        <>
          <DocumentTitleOption />
          <LinkedAccounts />
        </>
      )}
    </Page>
  );
}

function Option({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex items-center gap-4 border-b border-[--chart-line] py-4">
      <span className="grow">
        <span className="font-semibold">{title}</span>
        <span className="block text-sm text-[--chart-muted]">{hint}</span>
      </span>
      <input
        type="checkbox"
        className="toggle shrink-0"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}

function DocumentTitleOption() {
  const saved = useStore((state) => state.documentTitle);
  const [title, setTitle] = useState(saved);
  return (
    <form
      className="border-b border-[--chart-line] py-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        setDocumentTitle(title);
      }}
    >
      <label>
        <span className="font-semibold">Name of this time tracker</span>
        <span className="block pb-2 text-sm text-[--chart-muted]">
          The chat shows it, so you can tell several of them apart.
        </span>
        <input
          className="input input-bordered w-full"
          type="text"
          value={title}
          onChange={(ev) => setTitle(ev.target.value)}
        />
      </label>
      {title !== saved && (
        <button className="btn btn-primary mt-2 w-full">Save name</button>
      )}
    </form>
  );
}

/** For people who use a different account on each of their devices. */
function LinkedAccounts() {
  const people = useStore((state) => state.people);
  const { requests, waiting, linked, nameOf } = getAccountLinks();
  const [other, setOther] = useState("");
  const others = people
    .slice(1)
    .filter(({ id }) => !requests.includes(id) && !waiting.includes(id));

  const row = (id: string, text: string, button: string, link: boolean) => (
    <div key={id} className="flex items-center py-1">
      <span className="min-w-0 grow break-words">
        {nameOf(id)} {text}
      </span>
      <button className="btn btn-sm" onClick={() => linkAccount(id, link)}>
        {button}
      </button>
    </div>
  );

  return (
    // open when an answer is needed
    <details className="py-4" open={requests.length > 0}>
      <summary className="cursor-pointer font-semibold">
        Advanced: my other accounts
      </summary>
      <p className="py-2 text-sm">
        If you use this app with different accounts, link them here to see their
        times as one person. Both accounts have to confirm the link. An account
        appears here once it has an entry.
      </p>
      {linked.map((id) => row(id, "is linked", "Unlink", false))}
      {waiting.map((id) => row(id, "has to confirm", "Cancel", false))}
      {requests.map((id) => row(id, "says this is also you", "Confirm", true))}
      {others.length > 0 && (
        <div className="flex items-center py-1">
          <select
            className="select select-bordered select-sm mr-2 min-w-0 grow py-0"
            aria-label="account"
            value={other}
            onChange={(ev) => setOther(ev.target.value)}
          >
            <option value="">Choose an account</option>
            {others.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <button
            className="btn btn-sm"
            disabled={!other}
            onClick={() => {
              linkAccount(other, true);
              setOther("");
            }}
          >
            This is also me
          </button>
        </div>
      )}
    </details>
  );
}
