/**
 * Gemeinsame Admin-Bausteine (Pilot im Mail-Plugin, UI-Leitfaden §10). Hängt nur von React ab, nicht vom Plugin.
 */
export { Icon, isIconName, type IconName } from "./icons";
export { CopyButton, IconPicker, LabeledField, MenuButton, Popover, SaveStatus, Segmented, Toolbar, type MenuItem, type PickItem, type ToolbarButton } from "./controls";
export { AdminShell, Chip, DISCARD_QUESTION, PageHeader, SectionHead, useGuard, type Crumb, type NavItem } from "./shell";
export { ConfirmDialog, confirmRunner, confirmWordMatches, useConfirm, type ConfirmDialogProps, type ConfirmOptions } from "./confirm";
export { ListGroup, ListRow, ListSubgroup } from "./list";
export { BarChart, Shortcuts, StatGrid, StatusList, type BarDatum, type Shortcut, type Stat, type StatusItem, type Tone } from "./dashboard";
export { UI_CSS } from "./styles";
