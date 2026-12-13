# OneCliq engineering internship: take-home assessment

Hi Dhanush,

Thank you for your interest in OneCliq. FameHub shared your resume with us, and we'd like to invite you to the next step for our engineering internship: a take-home assessment. Nila from our team is copied and will help with any questions.

## The problem

Purchase departments keep their supplier list in Excel. States are written as TN, Tamilnadu or KA, GST numbers have spaces or typos, PANs do not always match the GSTIN, payment terms are written as 'Net 30' or 'immediate', and suppliers are listed twice. Build a small web app that takes a messy file like this and imports it cleanly into a fixed target format. For every row, it should report whether the row was imported, and if it wasn't, why.

## What to build

- **Sign-in screen.** A hardcoded username and password is fine.
- **Supabase backend.** Create your own free Supabase project, with a table that matches the attached target template.
- **Bulk import API.** An endpoint that accepts an uploaded Excel file, uses an LLM to understand and map the messy data to the target format, validates each row and writes the valid rows to Supabase.
- **Upload screen.** A signed-in user uploads a file and sees the result row by row: imported, not imported or skipped, with a clear reason for each row that wasn't imported. Add a "Download results" button that exports this row-by-row result as an Excel file.

## Ground rules

- **Dates:** wherever a rule says "today", "past" or "future", use the date of the upload in Indian time (IST).
- **Skipped vs not imported:** skipped means a row that isn't data at all, such as a blank row, a repeated header or a totals line. Not imported means a real data row that breaks a rule in the template.
- **Re-uploads:** uploading the same file again must not create duplicates. Rows that are already in the table are reported as skipped (already imported).
- **Clear table:** add a "Clear table" button, so that in the walkthrough we can start from an empty table.
- **How we score:** correct imports and clear reasons (40%), handling of the messy cases, including files you haven't seen (25%), code quality and README (20%), and the walkthrough (15%).

## Which LLM to use

Use the Google Gemini API. You can get a free API key from Google AI Studio (aistudio.google.com) with a Google account. If you already have paid access to the Claude API through the Anthropic Console, you may use that instead. A Claude.ai or Claude Code subscription does not include API access. Free tiers have rate limits, so design your import with that in mind. In your README, say which model you used and how you handled the limits.

## What is attached

- **V04-target-template.xlsx:** the target format. The "Field rules" sheet explains what each column must contain and when a row should not be imported, and the "Allowed" sheet lists the valid values. Follow every rule on that sheet.
- **V04-sample-files.zip:** three sample files, from easy to harder.

In the walkthrough we will also upload other, messier files to your app live, so build for the rules, not only for the samples.

## Using AI to build it

You are welcome to use Claude, Codex or any AI coding assistant, and we encourage it. We are assessing how well you engineer with AI. You are responsible for everything you submit, so please review and test what the AI writes.

## What to submit (reply to this email)

- A public URL for the app, hosted on the free tier of Vercel, Netlify, Render or Cloudflare.
- Test sign-in details.
- Your GitLab repository link. If it's private, add admin@onecliq.ai as a member with the Reporter role.
- A README covering how to run it, which LLM you used and how, your assumptions, and what works and what doesn't.

Keep your LLM API key on the server. Don't put it in the frontend or commit it to the repository. Please keep the app running until your walkthrough call.

**Deadline: Monday, 14 December 2026, 10:00 AM IST.** Include your full name and the date you're submitting.

**Next step:** after you submit, we'll set up a 20-minute walkthrough call. You'll take us through your solution, and we'll ask about your design choices, the messy cases and what you'd improve. Be ready to explain any part of your code.

If anything is unclear, reply with your question. Asking good questions early counts in your favour. Please reply now to confirm you've received this.

All the best,  
— Anbu (sent via Butler)
