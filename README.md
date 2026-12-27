# Mark archived Gmail messages as read

**Version 1.0.0** · [Check your installed version](#update-or-stop)

Archive an unread email in Gmail and it will be marked as read at the next
check, usually within **one minute**. You can close your browser after setup.
Messages already in your archive stay untouched, and new replies in your inbox
stay unread.

## Install in your browser

Use a computer and sign in to the Google account whose Gmail inbox you want
to use. You don't need to download anything or run commands.

1. **Copy the script.** Open [Archive.js](src/Archive.js) on GitHub and click
   **Copy raw file** (the overlapping squares above the code).
2. **Create your own copy.** Open [Google Apps Script](https://script.google.com/home)
   and click **New project**. Click **Untitled project** and name it
   **Mark archived emails as read**.
3. **Paste and save.** Click inside the `Code.gs` editor. Select all the sample
   code, replace it with what you copied, then click **Save** (the disk icon).
4. **Connect Gmail.** Click **+** next to **Services** on the left. Choose
   **Gmail API**, keep the defaults and click **Add**.
5. **Start the automatic checks.** In the toolbar, select **install** from the
   function menu and click **Run**. Choose **Review permissions** if prompted
   and confirm you're using the right account.
6. **Review access.** Google asks for permission to manage Gmail and run the
   script while you're away. The script checks message IDs and labels and marks
   messages as read. It doesn't read message bodies, send email or delete mail.
   If you trust the code and agree to the permissions, click **Allow**.

When the execution log says **Execution completed**, setup is done. You can
close the tab. You only need to run **install** once per account.

### Check that it works

In Gmail, pick an unread message with no replies. Click **Archive** from the
inbox without opening the message. After the next check, find it under
**More → All Mail**. Its subject should no longer be bold. For an immediate
check, select **markArchivedRead** in Apps Script and click **Run**.

### If you get stuck

| What you see | What to do |
| --- | --- |
| **install** is missing | Make sure you replaced all the sample code in `Code.gs` and saved it. |
| **Gmail is not defined** | Repeat step 4. You should see **Gmail** under **Services**. |
| **Google hasn't verified this app** | Check that the warning names your own project. Only if you trust the code, choose **Advanced → Go to [your project name]** and review the permissions. If your organization blocks access, contact your administrator. |
| Mail stays unread | Open **Triggers** (the clock icon) in your project. If there's no `markArchivedRead` entry, run **install** again. Otherwise, check **Executions** for errors. |

### Update or stop

Open your project in [Apps Script](https://script.google.com/home) and look at
the first line of `Code.gs`. Compare its version number with the one at the top
of this page. If yours is lower or has no version number, an update is available.

- **Update** — Replace the contents of `Code.gs` with the latest [Archive.js](src/Archive.js),
  save and run **install** again. This replaces the timer and keeps your progress.
- **Stop** — In the same project, open **Triggers**, click **⋮** beside
  `markArchivedRead` and choose **Delete trigger**. Messages already marked
  as read stay that way.

## For developers

<details>
<summary>Set up and maintain a separate project with clasp</summary>

Use this workflow instead of the browser installation above.

1. Use Node.js 20+ and run `npm ci`. The repo pins clasp in the lockfile.
2. Enable the [Apps Script API](https://script.google.com/home/usersettings)
   for the target account and run `npx clasp login` with that account.
3. Run `npm run setup` once to create a standalone project. The initial download
   goes to `.bootstrap/` to protect local code. Keep the generated `.clasp.json`
   private. On another machine, copy that file to the repo root to reuse the project.
4. Run `npm run push` and then `npx clasp open-script`.
5. In the editor, select **install**, click **Run** and authorize Gmail access
   and trigger management. Check **Triggers** for one `markArchivedRead` timer.
   The manifest enables the advanced Gmail service. For a custom Cloud project,
   also enable the Gmail API in that project.

When releasing an update, bump the version at the top of both `src/Archive.js`
and this README. Run `npm run push`. This runs the local tests and replaces
the remote project files with the contents of `src/`. Keep edits in Git.
The timer runs the latest saved code. To change the interval, set
`INTERVAL_MINUTES` to 1, 5, 10, 15 or 30, push and run `install` again.
Reinstalling preserves the checkpoint. To stop, delete the timer under **Triggers**.

</details>

### Cost and limits

- An idle check makes one [history request](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list).
  At one check per minute this is about 1,440 calls or 2,880 [Gmail quota units](https://developers.google.com/workspace/gmail/api/guides/quotas)
  per day. Idle checks with unchanged history skip the checkpoint write.
- When needed, the script searches unread mail outside the inbox, excluding
  drafts, snoozed mail, spam and trash. It requests IDs only, 500 per page,
  and stops once all candidates match. A large unread archive can require
  several pages. Writes cost 5 units per message or 50 per batch of 10–1,000.
- Gmail reports label changes. Moving mail to a folder or a rule removing
  `INBOX` can count as archiving. Mail delivered directly outside the inbox
  has no inbox removal. Undo before the search excludes the message.
  Changes between search and write can race with the timer.
- A failed run keeps its checkpoint for retry. If Gmail returns a persistent
  history 404 after a long pause, run **resetHistory** once. This resumes
  from now and leaves mail from the missing interval untouched.
