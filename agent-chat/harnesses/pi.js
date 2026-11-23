export default {
  id: "pi",
  label: "Pi",
  images: "path",
  mirror: false, // fork: the chat never types into, clears or reads back the agent's input box
  prompt: {},
  box: { style: "rules" },
  skills: { triggers: ["/"], invoke: "/skill:", user: ["~/.pi/agent/skills", "~/.agents/skills"], project: [".pi/skills", ".agents/skills"], skip: [] },
  reader: "pi",
  efforts: ["off", "minimal", "low", "medium", "high", "xhigh"],
  switching: { nextEffort: ["shift+tab"], screenEffort: { pattern: "Thinking level: (\\w+)" } },
};
