import { GAME_MODES, type GameStage } from "../game/modes";

export function modePicker(selected: GameStage, onChange: (stage: GameStage) => void) {
  const root = document.createElement("div");
  const choices = document.createElement("div");
  choices.className = "mode-choices";
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", "Choose a game");
  const description = document.createElement("p");
  description.className = "control-guide mode-description";
  description.setAttribute("role", "status");
  const buttons = GAME_MODES.map(mode => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${mode.icon} ${mode.label}`;
    button.setAttribute("aria-label", mode.label);
    button.onclick = () => { selected = mode.stage; update(); onChange(selected); };
    choices.append(button);
    return button;
  });
  const update = () => {
    buttons.forEach((button, index) => {
      const active = index === selected;
      button.className = `btn ${active ? "primary" : "ghost"}`;
      button.setAttribute("aria-pressed", String(active));
    });
    const mode = GAME_MODES[selected];
    description.textContent = `${mode.objective} ${mode.rule}`;
  };
  update();
  root.append(choices, description);
  return root;
}
