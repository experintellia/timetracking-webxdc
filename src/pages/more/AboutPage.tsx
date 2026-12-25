import { Page } from "../../components/Page";
import { isWebsite } from "../../util";

export function AboutPage() {
  const USPs = isWebsite
    ? [
        "No account and no cloud. Your entries never leave this browser.",
        "Aims to be easy to use.",
      ]
    : [
        "It's timetracking on multiple devices, but without the need for a cloud.",
        "You own your data.",
        "Aims to be easy to use.",
        "Nothing to install, because it's a webxdc app.",
      ];

  return (
    <Page title="About">
      <p>
        {isWebsite
          ? "Track what you work on, and see where your time went."
          : "Track your time on all your devices, for yourself or in a group where everyone has their own log."}
      </p>
      <h2 className="pb-1 pt-5 text-lg font-bold">Why use it?</h2>
      <ul className="list-disc space-y-1 pl-5">
        {USPs.map((usp, index) => (
          <li key={index}>{usp}</li>
        ))}
      </ul>
      {isWebsite ? (
        <>
          <h2 className="pb-1 pt-5 text-lg font-bold">Where are my entries?</h2>
          <p>
            Only in this browser. They are gone when you delete the data of this
            website, and some browsers do that on their own when you have not
            been here for a while. So export a backup now and then under More,
            Backup.
          </p>
          <h2 className="pb-1 pt-5 text-lg font-bold">
            Can I use it on several devices or in a group?
          </h2>
          <p>
            Yes, as a webxdc app in Delta Chat, where all your devices show the
            same entries. Import the backup there to take your entries with you.
          </p>
        </>
      ) : (
        <>
          <h2 className="pb-1 pt-5 text-lg font-bold">How can I use it?</h2>
          <p>
            Send it to yourself in the saved messages and track your time on all
            your devices. If they have different accounts, make a group with
            them and link the accounts under More, Options.
          </p>
          <h2 className="pb-1 pt-5 text-lg font-bold">How do groups work?</h2>
          <p>
            Everyone starts and stops only their own tasks. All people in the
            chat can see the times of everyone.
          </p>
          <h2 className="pb-1 pt-5 text-lg font-bold">
            How do I move to a new version or another chat?
          </h2>
          <p>
            Export a backup in the old app under More, Backup, and import it in
            the new one.
          </p>
        </>
      )}
    </Page>
  );
}
