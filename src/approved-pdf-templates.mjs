// Explicit opt-in: an inventory row or a generated generic PDF is not template approval.
// Enable a new project only after its Studio brochure is live and verified in both Studio and sender.
const approved=new Set(['cairo-plaza','kawn','vida']);
export const hasApprovedPdfTemplate=projectId=>approved.has(projectId);
