// A review authorizes one server operation. Do not split a draft into
// independent writes or silently discard fields from the original forms.
const stop = message => { throw Object.assign(new Error(message), {display:true}); };
const position = (team,id) => team.leads.includes(id) ? "lead" :
  team.members.includes(id) ? "member" : "none";

export function proposal(d, action) {
  const {kind,id,value:v} = action;
  const base_version = action.version;
  switch (kind) {
    case "user": {
      const old = d.admin.people[id];
      if (!old || old.name !== v.name || old.email !== v.email)
        stop("The account holder can change their display name in Profile. Contact email is unavailable.");
      const staff = ["title","supervisor","department","mode"].some(k => old[k] !== v[k]);
      if (v.roleId !== old.roleId) {
        if (staff) stop("Review a role change separately from work details.");
        return {base_version, kind:"role.assign", person_id:id, role_id:v.roleId};
      }
      if (!staff) stop("No work details have changed.");
      return {base_version, kind:"account.edit", person_id:id, title:v.title,
        department_id:v.department || null, supervisor_id:v.supervisor || null,
        work_mode:v.mode, effective_date:d.day};
    }
    case "status":
      if (!v.reason?.trim()) stop("Enter a reason for changing account access.");
      return {base_version, kind:"account.status", person_id:id, active:v.active, reason:v.reason.trim()};
    case "team": {
      if (v.remove) return {base_version,kind:"team.archive",team_id:id};
      const old = id ? d.teams.find(team => team.id === id) : {members:[],leads:[],projects:[]};
      if (!old) stop("Reopen Departments to check this team.");
      const roster = [...new Set([...old.members,...old.leads,...v.members,...v.leads])]
        .filter(person => position(old,person) !== position(v,person))
        .map(person => ({person_id:person,position:position(v,person)}));
      const listings = [...new Set([...old.projects,...v.projects])]
        .filter(project => old.projects.includes(project) !== v.projects.includes(project))
        .map(project => ({project_id:project,listed:v.projects.includes(project)}));
      if (id && !roster.length && !listings.length && old.name === v.name.trim())
        stop("No team details have changed.");
      return {base_version,kind:"team.edit",team_id:id || null,name:v.name.trim(),
        team_kind:v.type.toLowerCase(),roster,listings};
    }
    case "routing":
      return {base_version, kind:"routing.edit", operations:v.operations, substitute:v.delegate || null};
    case "role": {
      if (v.remove) return {base_version, kind:"role.retire", role_id:id};
      const has = k => v.permissions.includes(k);
      return {base_version, kind:"role.save", role_id:id || null, label:v.name, all_projects:has("all"),
        manage:has("manage"), approve:has("approve"), supervise:has("supervise"), share:has("share"),
        attendance:has("attendance")};
    }
    case "access":
    case "projectAccess": {
      const rules = Object.entries(v.rules).map(([key,mode])=>{
        const project_id = kind === "access" ? key : id;
        const [type,subject] = (kind === "access" ? id : key).split(":");
        if (!["user","team"].includes(type) || !subject) stop("Select a person or team.");
        if (!["inherit","deny","exclude","allow","tree"].includes(mode)) stop("Choose a project rule.");
        return {project_id,[type === "team" ? "team_id" : "person_id"]:subject,
          effect:mode === "inherit" ? "inherit" : ["deny","exclude"].includes(mode) ? "exclude" : "allow",
          scope:["tree","exclude"].includes(mode) ? "branch" : "node"};
      });
      if (!rules.length) stop("Choose a change to review.");
      return rules.length === 1 ? {base_version,kind:"project.rules",...rules[0]} :
        {base_version,kind:"project.rule_set",rules};
    }
    case "upload":
      return { base_version, kind:"entry.grants", project_id:id, person_id:v.person, upload:v.upload };
    default:
      stop("This change is not connected.");
  }
}
