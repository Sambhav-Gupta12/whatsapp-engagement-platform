import { Badge, type Row } from "./feature-core";

export function TemplatePreview({
  name,
  language,
  category,
  approval,
  components,
}: {
  name: string;
  language: string;
  category: string;
  approval: string;
  components: Row[];
}) {
  return (
    <div className="template-preview">
      <h4>{name}</h4>
      <p>
        {language} · {category} · <Badge>{approval}</Badge>
      </p>
      {components.map((component, index) => {
        const type = String(component.type || "").toUpperCase();
        if (
          ["BODY", "HEADER", "FOOTER"].includes(type) &&
          typeof component.text === "string"
        )
          return (
            <p key={index}>
              <strong>{type.toLowerCase()}:</strong> {component.text}
            </p>
          );
        return (
          <p key={index} className="alert">
            {type || "Unknown"} component cannot be previewed here. Check the
            approved provider template.
          </p>
        );
      })}
    </div>
  );
}
