import { Suspense } from "react";
import { Page } from "../../components/Page";
import { wrapPromise } from "../../util";

export function CreditsPage() {
  const devmode = () => {
    const devmode = localStorage.getItem("devmode") === "true" || false;
    localStorage.setItem("devmode", String(!devmode));
    location.reload();
  };

  return (
    <Page title="Credits">
      <p>This webxdc app was made by:</p>
      <ul className="list-disc pl-5">
        <li className="font-bold">Simon Laux</li>
        <li className="font-bold">WofWca</li>
        <li className="text-[--chart-muted]">
          and maybe You? If you want to see your name here, please contribute on
          github
        </li>
      </ul>
      <h2 className="pb-1 pt-5 text-lg font-bold">Packages</h2>
      <p>
        This project makes use of the following packages, thanks to all projects
        that we used:
      </p>
      <Suspense fallback={<>Loading</>}>
        <Licenses />
      </Suspense>
      <h2 className="pb-1 pt-5 text-lg font-bold">Developer mode</h2>
      <p>
        If you are a developer and want to debug this app or enable highly
        experimental features you can enable the special developer mode.
      </p>
      <button className="btn mt-3" onClick={devmode}>
        Toggle Devmode (reloads app)
      </button>
    </Page>
  );
}

const LicenseTXT = wrapPromise(
  fetch("./DependencyLicenses.txt").then((r) => r.text()),
);

function Licenses() {
  const licenseTxt = LicenseTXT.read();

  return (
    <code
      // so that it can be scrolled with the keyboard
      tabIndex={0}
      className="mt-2 block overflow-x-hidden overflow-y-scroll rounded border-2 border-solid border-slate-300 p-2"
      style={{ maxHeight: "50vh", whiteSpace: "pre-line" }}
    >
      {licenseTxt}
    </code>
  );
}
