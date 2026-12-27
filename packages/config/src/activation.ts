/** Actions that the server can report as an activation. Add the key actions of your product here. */
export type ActivationAction = "file.uploaded" | "ticket.created";

/** The action that shows that a new signup really uses the product. It feeds the activation KPI. */
export const activationAction: ActivationAction = "file.uploaded";
