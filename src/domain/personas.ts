/** Training personas. These are roles to practise, not authentication. */
export type Persona = {
  id: string; // person id
  name: string;
  title: string;
  summary: string;
  instructor?: boolean;
};

export const PERSONAS: Persona[] = [
  { id: "p-riley", name: "Riley Chen", title: "Identity analyst", summary: "Reads Entra logs. Eligible for narrow roles through PIM. Holds a custom security response role in Google." },
  { id: "p-harper", name: "Harper Singh", title: "Helpdesk", summary: "Password help for ordinary users in both platforms." },
  { id: "p-morgan", name: "Morgan Blake", title: "Messaging and groups admin", summary: "Runs Exchange Online and manages ordinary groups. Cannot touch role-assignable groups." },
  { id: "p-alex", name: "Alex Romero", title: "Identity operator", summary: "Creates and maintains ordinary accounts and groups in both platforms." },
  { id: "p-noor", name: "Noor Haddad", title: "Access policy admin", summary: "Writes Conditional Access policies and named locations." },
  { id: "p-dana", name: "Dana Whitfield", title: "Privileged role admin", summary: "Assigns roles, manages role-assignable groups and approves PIM requests." },
  { id: "p-taylor", name: "Taylor Brooks", title: "Google student admin", summary: "Manages Google accounts in the Students organizational unit only." },
  { id: "p-casey", name: "Casey Nguyen", title: "Google investigator", summary: "Searches Google logs, writes activity rules and works alerts." },
  { id: "p-sam", name: "Sam Okafor", title: "Network technician", summary: "Holds the admin account on the school switches. That account lives on the switch, not in Entra or Google." },
  { id: "p-instructor", name: "Lab instructor", title: "Instructor", summary: "Prepares exercises and approves requests. Instructor actions never earn learner credit.", instructor: true },
];

export const personaById = (id: string): Persona | undefined => PERSONAS.find((p) => p.id === id);
export const isInstructor = (id: string): boolean => personaById(id)?.instructor === true;
