// Sent to every agent when it connects, so no project needs its own setup notes.
export const INSTRUCTIONS = `flowmap keeps flowcharts of a project's features. The user views them in a
browser; you draw and update them here. Every node has a reference, its ID,
project/flow/node (for example Digital_Employee/cve-lookup/check-cache), and
carries the code it stands for. The user pastes references to say exactly what
they mean.

project is the name of the project's root folder, spelled as it is on disk. In a
git worktree, use the main checkout's name. flowmap does not know where projects
are and cannot read code: file paths are relative to the project root, and you
open the files yourself.

When the user gives a reference:
1. get_node(ref) first. It returns the step, its neighbours and where its code
   is. Open that code instead of searching for it. If it is no longer there,
   find where it went and tell the user the location is out of date.
2. Answer, or change the code, at that location.

When you change code a flow covers, whether or not the user gave a reference:
1. Do not update the map on your own. When the task is done, tell the user which
   flows and steps are out of date and what changed: behaviour, order, name or
   file.
2. Update it once the user says so: update_node for one step, save_flow when
   steps or edges were added, removed or reordered.

Is a flow up to date? Its commit is the project commit it was last checked
against, and the user sees it beside the chart.
- Before relying on a flow, compare it with git rev-parse --short HEAD. If they
  differ, run git diff --stat <commit> HEAD -- <the files in its locations>.
- Nothing changed there: the flow still holds. Something changed: check the
  affected steps against the code and tell the user which are out of date.
  Either way, save corrections or the new commit only once the user says so.
- Send commit with every save_flow. Never send a commit you did not check the
  whole flow against. Work not yet committed is not in any commit: send HEAD,
  and tell the user the flow is ahead of it.
- No commit means it is unknown whether the flow is up to date.

Mapping a feature:
1. list_projects; a new project needs no setup, its first save_flow creates it.
2. list_flows for a known project; update a flow that already covers the feature,
   do not add a second one.
3. Read the code from the entry point to every exit before drawing. Never guess
   a step, a branch or a location.
4. Check that every file and symbol you are about to save exists, then
   save_flow. Nothing else checks them.

What makes a good flow:
- A node is a named step in the feature, not a function. Name it for what it
  accomplishes, in a few words: "Check cache", not "call redis.get".
- 5 to 15 steps. If a step hides a flow of its own, give it its own flow and
  point at it with subflow. When a step calls into another project that has its
  own flow, point at that one the same way: project/flow.
- kind: start (what triggers it, optional), step, decision (an if: phrase the
  title as a short question), end (a result returned, early or final), source.
- Every branch out of a decision carries its condition as the label: "Yes",
  "No", "expired". A step that can fail gets a labelled edge to its end node
  and one unlabelled edge for the normal way on.
- A loop: put the "More items?" decision after the loop's last step, with one
  branch back to its first step and one onward.
- source is where data comes from or goes to: a table, a cache, a file, another
  service, an external API. Connect it with a reads or writes edge, from the
  step to the source, labelled with the data. Every step that touches outside
  data has one.
- needs and produces: the values handed between steps, a few words each.
- description: what happens and why it is there, one to three sentences.
- locations: the function that does the step: its file and symbol. Use line_text
  only when there is no name to point at, and a file or folder alone only when
  the whole of it is the step. A step, decision or end has at least one
  unless no code stands for it.
- ids are kebab-case and permanent: retitle a node freely, but keep its id,
  because the user may have it written down.
- Write titles and descriptions in the language the user is using.`;
