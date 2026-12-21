// Opens a pull request with the fixed files through the GitHub API.
// The local git repository is never modified.
import { execFileSync } from "node:child_process";
import { Octokit } from "octokit";

export type ChangedFile = { path: string; before: string; after: string };

export async function openPullRequest(repo: string, files: ChangedFile[], body: string): Promise<string> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is not set");

  const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  const remote = git("remote", "get-url", "origin");
  const match = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/.exec(remote);
  if (!match) throw new Error(`origin is not a GitHub repository: ${remote}`);
  const [, owner, name] = match;
  const prefix = git("rev-parse", "--show-prefix"); // e.g. "demo-site/"

  const octokit = new Octokit({ auth: token });
  const base = process.env.ACCESSFIX_BASE_BRANCH || (await octokit.rest.repos.get({ owner, repo: name })).data.default_branch;
  const head = (await octokit.rest.git.getRef({ owner, repo: name, ref: `heads/${base}` })).data.object.sha;

  // Never overwrite work: the files on GitHub must match the ones that were fixed.
  for (const file of files) {
    const { data } = await octokit.rest.repos.getContent({ owner, repo: name, path: prefix + file.path, ref: head });
    const remoteContent = "content" in data ? Buffer.from(data.content, "base64").toString("utf8") : "";
    if (remoteContent !== file.before) {
      throw new Error(`${prefix + file.path} differs from branch ${base} on GitHub: push your changes first`);
    }
  }

  const tree = await octokit.rest.git.createTree({
    owner,
    repo: name,
    base_tree: head,
    tree: files.map((file) => ({ path: prefix + file.path, mode: "100644", type: "blob", content: file.after })),
  });
  const commit = await octokit.rest.git.createCommit({
    owner,
    repo: name,
    message: "fix: accessibility issues found by AccessFix",
    tree: tree.data.sha,
    parents: [head],
  });
  const branch = `accessfix/${Date.now()}`;
  await octokit.rest.git.createRef({ owner, repo: name, ref: `refs/heads/${branch}`, sha: commit.data.sha });
  const pr = await octokit.rest.pulls.create({
    owner,
    repo: name,
    base,
    head: branch,
    title: "Fix accessibility issues (AccessFix)",
    body,
  });
  return pr.data.html_url;
}
