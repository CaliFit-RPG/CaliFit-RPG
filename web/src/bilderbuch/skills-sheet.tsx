import { DEFAULT_LOADOUT, SKILLS, skillById } from "../game/skills";
import { skillSvg } from "./skills";
import "./skills-sheet.css";

/** Kontaktbogen. Nur im Probe-Build, nicht im Release. */
export function SkillsSheet() {
  return (
    <main class="skill-sheet">
      <h1>Fähigkeiten</h1>
      <div class="skill-slots" id="plaetze">
        {DEFAULT_LOADOUT.map((id, index) => {
          const skill = skillById(id);
          return (
            <span key={index} class={`skill-slot${skill === undefined ? " is-empty" : ""}`} data-slot={index} data-skill={id ?? ""}>
              <span class="skill-face">{skill === undefined ? null : <span dangerouslySetInnerHTML={{ __html: skillSvg(skill.id) }} />}</span>
              <b>{skill?.name ?? ""}</b>
            </span>
          );
        })}
      </div>
      <div class="skill-grid">
        {SKILLS.map((skill) => (
          <span key={skill.id} class="skill-card" id={skill.id} data-skill={skill.id}>
            <span class="skill-face">
              <span dangerouslySetInnerHTML={{ __html: skillSvg(skill.id) }} />
            </span>
            <b>{skill.name}</b>
            {skill.gold === 0 ? null : (
              <span class="skill-gold">
                <i />
                {skill.gold}
              </span>
            )}
          </span>
        ))}
      </div>
    </main>
  );
}
