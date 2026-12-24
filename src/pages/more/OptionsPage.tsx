import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getAccountLinks,
  linkAccount,
  setDocumentTitle,
  setNameAfterwards,
  useStore,
} from "../../store";

export function OptionsPage() {
  const navigate = useNavigate();
  const nameAfterwards = useStore((state) => state.nameAfterwards);

  const [hide_track_page_stats, internal_set_hide_track_page_stats] = useState(
    localStorage.getItem("hide_track_page_stats") === "true",
  );
  const setHideTrackPageStats = (value: boolean) => {
    localStorage.setItem("hide_track_page_stats", String(value));
    internal_set_hide_track_page_stats(value);
  };

  return (
    <div className="flex h-full flex-col">
      <button className="w-full p-2 text-start" onClick={() => navigate(-1)}>
        &lt; Back
      </button>
      <hr />
      <div className="overflow-y-scroll">
        <h1 className="px-2 py-1 text-2xl">Options</h1>
        <div className="px-2">
          <label className="label cursor-pointer">
            <span className="label-text">Hide Stats Summary on Track Page</span>
            <input
              type="checkbox"
              checked={hide_track_page_stats}
              onChange={() => setHideTrackPageStats(!hide_track_page_stats)}
            />
          </label>
          <label className="label cursor-pointer">
            <span className="label-text pr-3">
              Name tasks afterwards
              <br />
              <span className="text-sm opacity-70">
                Instead of starting a timer, you say what you did when you are
                done. This applies to you on all your devices.
              </span>
            </span>
            <input
              type="checkbox"
              checked={nameAfterwards}
              onChange={() => setNameAfterwards(!nameAfterwards)}
            />
          </label>
          <DocumentTitleOption />
          <LinkedAccounts />
        </div>
      </div>
    </div>
  );
}

function DocumentTitleOption() {
  const currentDocumentTitle = useStore((state) => state.documentTitle);
  const [title, setTitle] = useState(currentDocumentTitle);

  const updateTitle = () => {
    setDocumentTitle(title);
  };
  return (
    <label className="label cursor-pointer">
      <span className="label-text">Document Title</span>
      <input
        className="mx-3 min-w-0 flex-grow"
        type="text"
        value={title}
        onChange={(ev) => setTitle(ev.target.value)}
      />
      <button className="btn" onClick={updateTitle}>
        Update Title
      </button>
    </label>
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
      <span className="grow">
        {nameOf(id)} {text}
      </span>
      <button className="btn btn-sm" onClick={() => linkAccount(id, link)}>
        {button}
      </button>
    </div>
  );

  return (
    // open when an answer is needed
    <details className="p-1" open={requests.length > 0}>
      <summary className="label-text cursor-pointer">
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
            className="select select-bordered select-sm mr-2 grow py-0"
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
