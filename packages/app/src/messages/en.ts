/**
 * All UI text, in English. `t(key)` accepts only keys that are in this object, so a key that is
 * used but missing fails typecheck. `{name}` is a placeholder filled by `t(key, { name })`.
 * Domain words follow CONTEXT.md.
 */
export const en = {
  "app.name": "Wirepath",
  "app.tagline": "Plan the cables of a house, on your own machine.",

  // Start screen
  "start.newProject": "New project",
  "start.newProjectHint": "Starts in this tab. Download it as a .zip to keep it.",
  "start.empty": "Empty",
  "start.fromSample": "From the sample house",
  "start.emptyName": "Untitled project",
  "start.level": "Ground floor",
  "start.openProject": "Open project",
  "start.openZip": "Open .zip",
  "start.openZipLabel": "Choose a .zip file",
  "start.openZipHint": "A project you downloaded from Wirepath.",
  "start.error": "This project could not be created: {reason}",
  "start.openFolder": "Open folder",
  "start.openFolderHint": "A project folder on this computer. Wirepath saves into it as you work.",
  "start.openFolderError": "This folder could not be opened: {reason}",
  "start.recent": "Recent project",
  "start.recentOpen": "Reopen {name}",
  "start.recentFolder": "Folder {folder}. Reopening asks for access to it again.",
  "start.recentForget": "Forget",
  "start.newInFolder": "New project in a folder…",
  "start.sampleInFolder": "Sample house in a folder…",
  "start.newInFolderHint": "Or keep a new project in an empty folder. Wirepath saves into it as you work.",
  "start.folderNotEmpty": "That folder already has files in it. Pick an empty folder, or use Open folder.",

  // A project that would not open
  "openError.title": "This project could not be opened",
  "openError.file": "File: {file}",
  "openError.invalid":
    "plan.json is not a valid plan. Each line starts with where the problem is in the file.",
  "openError.newer":
    "This project was saved by a newer Wirepath (plan version {fileVersion}; this Wirepath reads up to version {supportedVersion}). Open it with a newer Wirepath.",
  "openError.back": "Back to start",

  // Top bar
  "bar.projectMenu": "Project menu",
  "bar.closeProject": "Close project",
  "bar.downloadZip": "Download .zip",
  "bar.zipMode": "Zip project, kept in this tab",
  "bar.folderMode": "Folder project “{name}”, saved as you work",
  "bar.unsaved": "Unsaved changes",
  "bar.closeNotSaved": "This project has changes that are not saved to its folder. Close it anyway?",
  "bar.closeUnsaved": "This project has changes you have not downloaded. Close it anyway?",
  "bar.levelMenu": "Level",
  "bar.levelAttic": "{level}, attic",
  "bar.undo": "Undo",
  "bar.redo": "Redo",
  "bar.shortcuts": "Shortcuts",

  "bar.units": "Units",
  "bar.unitsHint": "Lengths are shown in this unit. A number typed without a unit is read in it.",
  "bar.addLevel": "Add Level above",
  "bar.addLevelHint": "moves the attic",
  "bar.snapshots": "Snapshots",
  "snapshots.name": "Snapshot name",
  "snapshots.save": "Save Snapshot",
  "snapshots.nameRequired": "Give the Snapshot a name.",
  "snapshots.empty": "No Snapshots yet. A Snapshot keeps this state so you can come back to it.",
  "snapshots.here": "working state from here",
  "snapshots.hereChanged": "working state from here, changed since",
  "snapshots.restore": "Restore",
  "snapshots.restoreName": "Restore {name}",
  "snapshots.restoreConfirm":
    'Restore {name}? Your current work is kept as the Snapshot "Before restoring {name}". Undo history is cleared.',

  // Levels
  "level.newName": "Level {n}",

  // Canvas
  "canvas.label": "{level} plan",
  "canvas.floor": "Floor",
  "canvas.attic": "Attic",
  "canvas.modeLabel": "Floor or attic",
  "canvas.zoomIn": "Zoom in",
  "canvas.zoomOut": "Zoom out",
  "canvas.fit": "Fit the plan",
  "canvas.roomArea": "{area} m²",

  // Tool rail and inspector
  "rail.label": "Tools",
  "inspector.label": "Inspector",
  "inspector.tool": "tool",
  "inspector.level": "Level",
  "inspector.name": "Name",
  "inspector.removeLevel": "Remove Level",
  "inspector.removeLevelWarning": "Remove {level} and everything on it? Undo brings it back.",
  "inspector.removeLevelConfirm": "Remove",
  "inspector.removeLevelKeep": "Keep",
  "inspector.elevation": "Elevation",
  "inspector.ceilingHeight": "Ceiling height",

  // Status bar
  "status.scale": "1 m = {pixels} px",
  "status.notSaved": "Not saved: {reason}",
  "status.saved": "Saved",
  "status.saving": "Saving…",
  "status.retry": "Retry",
  "status.downloadZip": "Download .zip",

  // Why a save did not work
  "save.noPermission": "Wirepath no longer has access to the folder",
  "save.diskFull": "the disk is full",
  "save.folderGone": "the folder or a file in it is gone",
  "save.diskChanged": "plan.json changed on disk",

  // plan.json changed on disk since the last save
  "diskChanged.title": "plan.json changed on disk",
  "diskChanged.body":
    "Another program changed plan.json since Wirepath last saved it. Autosave is paused until you choose.",
  "diskChanged.reload": "Reload from disk",
  "diskChanged.keep": "Keep mine (overwrite)",

  // Notices above the canvas
  "notice.upgraded": "Upgraded. The original is kept as a Snapshot.",
  "notice.dismiss": "Dismiss",

  // Warnings: the status-bar count, the list, and the text of each rule (`warning.<ruleId>`)
  "warnings.none": "No warnings",
  "warnings.warning": "{count} warning",
  "warnings.warnings": "{count} warnings",
  "warnings.note": "{count} note",
  "warnings.notes": "{count} notes",
  "warnings.open": "Warnings",
  "warnings.empty": "No warnings. The plan breaks no rule.",
  "warnings.project": "Project",
  "warnings.severityWarning": "warning",
  "warnings.severityInfo": "note",
  "warnings.inspector": "Warnings of the selection",
  "warnings.otherMode": "{count} in the other view",
  "warning.no-main-board": "No main board",

  // Tools
  "tool.select": "Select",
  "tool.pan": "Pan",
  "tool.calibrate": "Calibrate",
  "tool.wallFace": "Wall face",
  "tool.rectangle": "Rectangle room",
  "tool.divider": "Room divider",
  "tool.room": "Room",
  "tool.opening": "Opening",
  "tool.device": "Device",
  "tool.eave": "Eave face",
  "tool.trunk": "Trunk area",
  "tool.avoid": "Avoid area",
  "tool.keepOut": "Keep-out area",

  // What each tool does, shown in the status bar
  "hint.select": "Click anything on the plan to select it.",
  "hint.pan": "Drag to pan. Scroll to zoom. 0 fits the plan.",
  "hint.calibrate": "Drag A and B onto a known edge and type its length.",
  "hint.wallFace": "Click along one side of a wall to trace a Wall face.",
  "hint.rectangle": "Drag from one inner corner of a room to the opposite one.",
  "hint.divider": "Click on a Wall face or a Room divider to start an open-plan split.",
  "hint.room": "Click inside a closed loop of inner faces to make a room.",
  "hint.opening": "Pick an Opening type, then click a Wall face to place it.",
  "hint.device": "Pick a device type, then click in a room or on a face.",
  "hint.eave": "Click outer Wall faces where the roof comes down.",
  "hint.trunk": "Click corners for a polygon, or drag for a rectangle.",
  "hint.avoid": "Click corners for a polygon, or drag for a rectangle.",
  "hint.keepOut": "Click corners for a polygon, or drag for a rectangle.",

  // Keyboard shortcuts: group titles and the actions that are not tools
  "keys.sheetTitle": "Keyboard shortcuts",
  "keys.close": "Close",
  "keys.floorTools": "Floor tools",
  "keys.atticTools": "Attic tools",
  "keys.drawing": "While drawing",
  "keys.everywhere": "Everywhere",
  "keys.pan": "Pan, or hold Space",
  "keys.wallFace": "Wall face, again to switch pair / single",
  "keys.finish": "Finish or close",
  "keys.removeCorner": "Remove the last corner",
  "keys.typeLength": "Type a length or thickness",
  "keys.snapOff": "Snapping off",
  "keys.freeAngle": "Free angle (attic areas)",
  "keys.flipSwing": "Flip the swing (Opening)",
  "keys.cycleHinge": "Cycle the hinge (Opening)",
  "keys.cancel": "Cancel, then disarm, then clear the selection",
  "keys.undo": "Undo",
  "keys.redo": "Redo",
  "keys.delete": "Delete the selection",
  "keys.levelUp": "Level up, the attic is above the top Level",
  "keys.levelDown": "Level down",
  "keys.fit": "Fit the plan",
  "keys.zoom": "Zoom in",
  "keys.zoomOut": "Zoom out",
  "keys.download": "Download .zip (zip mode)",
  "keys.help": "This sheet",
} as const;
