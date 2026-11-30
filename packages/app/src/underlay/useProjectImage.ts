import type { Project } from "@wirepath/engine";
import { useEffect, useState } from "react";
import { projectImage, type ImageInfo } from "./imageFile.ts";

/** The decoded image of a project file, once it has been read; null until then or when it cannot be shown. */
export function useProjectImage(project: Project | null, file: string | undefined): ImageInfo | null {
  const [loaded, setLoaded] = useState<{ project: Project; file: string; info: ImageInfo } | null>(null);
  useEffect(() => {
    if (project === null || file === undefined) return;
    let current = true;
    void projectImage(project, file).then((info) => {
      if (current && info !== null) setLoaded({ project, file, info });
    });
    return () => {
      current = false;
    };
  }, [project, file]);
  return loaded !== null && loaded.project === project && loaded.file === file ? loaded.info : null;
}
