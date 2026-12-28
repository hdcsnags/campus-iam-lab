/** Named fictional people. They are kept out of background noise so exercises have exact expected results. */
export type CastMember = { key: string; name: string; kind: "student" | "staff"; school: string; dept: string; title?: string; ou: string };
const st = (key: string, name: string, school: string, dept: string): CastMember => ({ key, name, kind: "student", school, dept, ou: `ou-stu-${school}` });
const sf = (key: string, name: string, school: string, dept: string, title: string, ou: string): CastMember => ({ key, name, kind: "staff", school, dept, title, ou });

export const SCHOOLS = [
  { id: "lakeside", name: "Lakeside Secondary" }, { id: "cedar", name: "Cedar Grove Secondary" }, { id: "northfield", name: "Northfield Public" },
  { id: "riverside", name: "Riverside Public" }, { id: "maple", name: "Maple Hill Public" }, { id: "office", name: "District Office" },
];
export const ORG_UNITS = [
  { id: "ou-root", name: "Example Valley" },
  { id: "ou-staff", name: "Staff", parentId: "ou-root" }, { id: "ou-students", name: "Students", parentId: "ou-root" },
  { id: "ou-teachers", name: "Teachers", parentId: "ou-staff" }, { id: "ou-schooloffice", name: "School Office", parentId: "ou-staff" },
  { id: "ou-leaders", name: "School Leaders", parentId: "ou-staff" }, { id: "ou-it", name: "IT Services", parentId: "ou-staff" }, { id: "ou-district", name: "District Office", parentId: "ou-staff" },
  ...SCHOOLS.filter((s) => s.id !== "office").map((s) => ({ id: `ou-stu-${s.id}`, name: s.name, parentId: "ou-students" })),
];

export const CAST: CastMember[] = [
  sf("riley", "Riley Chen", "office", "IT Services", "Identity Analyst", "ou-it"),
  sf("harper", "Harper Singh", "office", "IT Services", "Helpdesk Technician", "ou-it"),
  sf("morgan", "Morgan Blake", "office", "IT Services", "Collaboration Specialist", "ou-it"),
  sf("alex", "Alex Romero", "office", "IT Services", "Identity Operator", "ou-it"),
  sf("noor", "Noor Haddad", "office", "IT Services", "Access Policy Administrator", "ou-it"),
  sf("dana", "Dana Whitfield", "office", "IT Services", "Identity Lead", "ou-it"),
  sf("taylor", "Taylor Brooks", "office", "IT Services", "Student Accounts Technician", "ou-it"),
  sf("casey", "Casey Nguyen", "office", "IT Services", "Security Investigator", "ou-it"),
  sf("instructor", "Lab Instructor", "office", "IT Services", "Instructor", "ou-it"),
  sf("devon", "Devon Hart", "office", "IT Services", "Software Packager", "ou-it"),
  sf("avery", "Avery Lindqvist", "northfield", "Mathematics", "Teacher", "ou-teachers"),
  sf("rowan", "Rowan Patel", "riverside", "Administration", "Principal", "ou-leaders"),
  sf("imani", "Imani Cole", "maple", "English", "Teacher", "ou-teachers"),
  sf("fiona", "Fiona Grant", "office", "Finance", "Payroll Officer", "ou-district"),
  sf("lena", "Lena Ortiz", "cedar", "School Office", "Office Administrator", "ou-schooloffice"),
  st("jordan", "Jordan Miller", "lakeside", "Grade 11"),
  st("jordanmills", "Jordan Mills", "lakeside", "Grade 10"),
  st("noah", "Noah Field", "northfield", "Grade 8"),
  st("mia", "Mia Torres", "lakeside", "Grade 12"),
  st("eli", "Eli Marsh", "cedar", "Grade 9"),
  st("theo", "Theo Banks", "riverside", "Grade 7"),
  st("kai", "Kai Moreno", "maple", "Grade 8"),
];
export const loginFor = (name: string, kind: "student" | "staff"): string =>
  `${name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/ +/g, ".")}@${kind === "student" ? "students" : "staff"}.example.org`;
