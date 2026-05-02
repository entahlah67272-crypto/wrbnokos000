import { useEffect } from "react";

/**
 * Hook to inject JSON-LD schema scripts into the document head
 */
export function useJsonLdSchema(schema, key = "default") {
  useEffect(() => {
    if (!schema) return;

    const scriptId = `json-ld-${key}`;
    
    // Remove existing script if it exists
    const existingScript = document.getElementById(scriptId);
    if (existingScript) {
      existingScript.remove();
    }

    // Create and inject new script
    const script = document.createElement("script");
    script.id = scriptId;
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(schema);
    
    document.head.appendChild(script);

    console.log(`[JSON-LD] Injected schema: ${key}`);

    return () => {
      const element = document.getElementById(scriptId);
      if (element) {
        element.remove();
      }
    };
  }, [schema, key]);
}

/**
 * Hook to inject multiple JSON-LD schemas
 */
export function useJsonLdSchemas(schemas = {}) {
  useEffect(() => {
    const scriptIds = [];

    Object.entries(schemas).forEach(([key, schema]) => {
      if (!schema) return;

      const scriptId = `json-ld-${key}`;
      scriptIds.push(scriptId);

      // Remove existing script if it exists
      const existingScript = document.getElementById(scriptId);
      if (existingScript) {
        existingScript.remove();
      }

      // Create and inject new script
      const script = document.createElement("script");
      script.id = scriptId;
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(schema);

      document.head.appendChild(script);
      console.log(`[JSON-LD] Injected schema: ${key}`);
    });

    return () => {
      scriptIds.forEach((scriptId) => {
        const element = document.getElementById(scriptId);
        if (element) {
          element.remove();
        }
      });
    };
  }, [schemas]);
}
