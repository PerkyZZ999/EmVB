export * from "./limits.ts";
export {
  LAYOUT_SCHEMA_VERSION,
  CONTRACT_VERSION,
  cssTypeName,
  Layout,
  type LayoutNode,
  type UnknownNode,
  ContainerNode,
  DivBlockNode,
  FlexboxNode,
  SvgNode,
  TabPanelNode,
  HeadingNode,
  BreadcrumbsNode,
  MAX_TEXT_MARKS,
  type TextMark,
  SpacerNode,
  DividerNode,
  TextNode,
  CodeBlockNode,
  LabelNode,
  LinkNode,
  ButtonNode,
  ListNode,
  ImageNode,
  IconNode,
  VideoNode,
  NodeId,
  CONTAINER_TAGS,
  TEXT_TAGS,
  KNOWN_ELEMENT_TYPES,
  isContainerNode,
  isDivBlockNode,
  isFlexboxNode,
  isLayoutParentNode,
  isTabsNode,
  isTabPanelNode,
  isFormNode,
  isLoopNode,
  isSectionNode,
  isParentNode,
  isFormFieldType,
  FORM_FIELD_TYPES,
  FIELD_NAME_PATTERN,
  MAX_FIELD_NAME,
  isHeadingNode,
  isUnknownNode,
  FormNode,
  LoopNode,
  LoopEmptyNode,
  Variant,
  AB_TEST_NAME,
  Audience,
  AUDIENCE_DEVICES,
  AUDIENCE_SEGMENT,
  LOOP_DISPLAYS,
  LOOP_ORDERS,
  SectionNode,
  TextInputNode,
  TextareaNode,
  SelectNode,
  CheckboxNode,
  RadioNode,
  SubmitNode,
  PostTitleNode,
  PostExcerptNode,
  PostContentNode,
  PostImageNode,
  PostLinkNode,
  PaginationNode,
  BIND_SOURCES,
  Binding,
  type BindSource,
  type NodeExtras,
} from "./schema/layout.ts";
export {
  type FieldKind,
  type FieldOption,
  type FieldDescriptor,
  type ElementDescriptor,
} from "./schema/descriptors.ts";
export {
  ELEMENTS,
  ELEMENT_DESCRIPTORS,
  defaultElement,
  iconHasAdjustableStroke,
  iconHasOwnColors,
  type ElementType,
} from "./elements/index.ts";
export {
  commitPlainText,
  isMultilineText,
  isPlainTextNode,
  plainTextOf,
  withPlainText,
} from "./elements/plain-text.ts";
export { layoutSearchText } from "./search-text.ts";
export {
  StyleProps,
  FlatStyleProps,
  Motion,
  type StylePatch,
  StyleStates,
  DeviceStyles,
  OwnStyle,
  WideStyle,
  HiddenOn,
  ColorValue,
  Length,
  LengthValue,
  VariableRef,
} from "./schema/style.ts";
export { STYLE_STATES, type StyleStateName } from "./schema/state-names.ts";
export {
  flattenMotion,
  nestMotion,
  patchNestedStyle,
  upgradeLegacyNode,
  FLAT_MOTION_KEYS,
  isFlatMotionKey,
} from "./migrate/v18.ts";
export { renderableDesign, renderableLayout, renderableNode, renderableStyle } from "./contract.ts";
export {
  upgradeLayout,
  isNewerThanSupported,
  LAYOUT_MIGRATIONS,
  DESIGN_MIGRATIONS,
  type Migration,
  type UpgradeResult,
} from "./migrate/index.ts";
export {
  validateLayout,
  validateDesign,
  summarizeIssues,
  byteLength,
  type LayoutIssue,
  type LayoutValidation,
  type DesignValidation,
} from "./validate.ts";
export { nestingIssues } from "./nesting.ts";
export { mergeDesign, type DesignConflict } from "./design/merge.ts";
export { designChanges, designChangeLabel, type DesignChange } from "./design/diff.ts";
export {
  DESIGN_SCHEMA_VERSION,
  DEFAULT_STYLE_TAGS,
  DesignSystem,
  ColorVariable,
  emptyDesign,
  FontVariable,
  FONT_FAMILY_NAME,
  LengthVariable,
  type DefaultStyleTag,
  type FontFace,
} from "./schema/design.ts";
export { fontFaceRules } from "./css/font-face.ts";
export {
  base64ToBytes,
  bytesToBase64,
  FONT_FILE_LIMIT,
  FONT_ID,
  FONT_MAX_BYTES,
  fontFileId,
  fontFileProblem,
  fontFileUrl,
} from "./fonts/files.ts";
export {
  DEFAULT_GOOGLE_SUBSETS,
  GOOGLE_CSS_HOST,
  GOOGLE_FAMILY,
  GOOGLE_FILE_HOST,
  GOOGLE_FILES_PER_FACE,
  GOOGLE_SUBSET,
  GOOGLE_USER_AGENT,
  GOOGLE_WEIGHTS,
  googleCssUrl,
  parseGoogleFontCss,
  pickGoogleFaces,
} from "./fonts/google.ts";
export {
  MAX_VARIABLES,
  variableListFull,
  findVariableUsages,
  findVariableUsagesInDesign,
  clearVariableRefs,
  removeVariable,
  renameVariable,
  variableNameTaken,
  variableNameTakenMessage,
  duplicateVariable,
  deleteVariable,
  refMatchesKind,
  type VariableKind,
  type VariableUsage,
} from "./design/variables.ts";
export { classStylesInListOrder, resolveCascade } from "./design/cascade.ts";
export {
  findMissingRequiredFields,
  layoutHasForm,
  requiredFieldIssues,
  requiredFieldIssueText,
  type MissingRequiredField,
  type RequiredFieldInfo,
  type RequiredFieldIssue,
} from "./forms/binding.ts";
export {
  fieldsOf,
  fieldByName,
  impossibleRangeFields,
  mismatchedControls,
  type ImpossibleRangeField,
  type MismatchedControl,
  type PublicFormDefinition,
  type PublicFormField,
  type FormDefinitions,
} from "./forms/definition.ts";
export { FORMS_SUBMIT_PATH } from "./render/index.ts";

export {
  cleanClassName,
  nameKey,
  MAX_CLASSES,
  moveClassId,
  addClassId,
  removeClassId,
  findClassUsages,
  clearClassRefs,
  duplicateClass,
  moveDesignClass,
  renameClass,
  classNameTaken,
  classNameTakenMessage,
  patchClassStyle,
  replaceClassId,
  hasLocalStyles,
  localToClassRefusal,
  localStylesToClass,
} from "./design/classes.ts";
export { hasStateStyles, patchClassState, patchStates } from "./design/states.ts";
export {
  designFromJson,
  designToJson,
  importLosses,
  MAX_DESIGN_FILE_BYTES,
  type DesignImport,
  type ImportRename,
  uniqueImportNames,
  type ImportLosses,
} from "./design/transfer.ts";
export {
  hiddenOnDevice,
  hiddenOnEveryDevice,
  patchClassDevices,
  patchClassWide,
  patchDeviceStyle,
  patchWideStyle,
  toggleHidden,
  toggleHiddenOn,
  wideHideIsOwn,
  type ResponsiveDevice,
} from "./design/devices.ts";
export {
  renderPage,
  sharedPartCss,
  type RenderMode,
  type RenderResult,
  type RenderWarning,
} from "./render/index.ts";
export { serialize, isAllowedTag, isAllowedAttr, type VNode } from "./render/vnode.ts";
export { escapeAttr, escapeText } from "./sanitize/escape.ts";
export { sanitizeHref } from "./sanitize/href.ts";
export { isSafeFontStack } from "./sanitize/css.ts";
export { sanitizeMediaUrl } from "./sanitize/media-url.ts";
export {
  sanitizeSvgMarkup,
  sanitizeSvgReport,
  isSafeSvgMarkup,
  isAllowedSvgImageHref,
  type SvgReport,
} from "./sanitize/svg.ts";
export {
  prepareUploadedSvg,
  UPLOAD_SVG_MAX_BYTES,
  type PreparedSvg,
  type UploadedIcon,
  type UploadedIconItem,
} from "./sanitize/svg-upload.ts";
export { resolveEmbedUrl, type EmbedTarget } from "./sanitize/embed-url.ts";
export { summarizeLayout, type LayoutSummary } from "./stats.ts";
export {
  BINDABLE_FIELDS,
  BIND_SOURCE_LABELS,
  MAX_BOUND_LENGTH,
  POST_BIND_KEYS,
  SITE_BIND_KEYS,
  applyBindings,
  boundValue,
  bindableFields,
  hasBindings,
  layoutUsesSource,
  paramsFromSearch,
  resolveBinding,
  siteBindingValues,
  withBinding,
  type BindKind,
  type BindableField,
  type BindingData,
} from "./data/bindings.ts";
export {
  findNode,
  updateNode,
  removeNode,
  insertNode,
  nodeIdAtPath,
  newNodeId,
  starterLayout,
  pageSlug,
  slugify,
  type Removed,
} from "./tree-ops.ts";
export {
  REASONS,
  addNode,
  addNodeNear,
  addSectionNear,
  canDrop,
  duplicateNode,
  wrapNode,
  wrapInThemeSection,
  WRAP_TYPES,
  type WrapType,
  createVariantB,
  endAbTest,
  defaultTestName,
  firstChild,
  insertionPoint,
  moveDown,
  moveIn,
  moveNode,
  moveOut,
  moveUp,
  nextInOrder,
  parentOf,
  previousInOrder,
  selectionAfterDelete,
  subtreeSize,
  withFreshIds,
  layoutFromPageTemplate,
  CSS_ID_KEPT,
  type Allowed,
  type Arranged,
  type DragSource,
  type Place,
  type Refusal,
} from "./arrange.ts";
export {
  BUNDLED_ICONS,
  BUNDLED_ICON_IDS,
  getBundledIcon,
  type BundledIcon,
  type IconPrimitive,
} from "./icons/catalog.ts";

export {
  CONDITIONS_SCHEMA_VERSION,
  MAX_CONDITION_RULES,
  defaultConditions,
  defaultConditionsFor,
  validateConditions,
  matchesConditions,
  conditionSpecificity,
  conditionsSpecificity,
  themePartLocationApplies,
  contentPartTypeForContext,
  pickThemePartWinner,
  listMatchingThemeParts,
  type ConditionRule,
  type ConditionsDoc,
  type ConditionsValidation,
  type ThemeRequestContext,
  type ThemePartCandidate,
} from "./theme/conditions.ts";

export {
  THEME_PART_TYPES,
  CONTENT_THEME_PART_TYPES,
  ITEM_THEME_PART_TYPES,
  OVERLAY_THEME_PART_TYPES,
  THEME_PART_TYPE_LABELS,
  isThemePartType,
  parseThemePartType,
  isContentThemePartType,
  isItemThemePartType,
  isOverlayThemePartType,
  type ThemePartType,
  type ContentThemePartType,
  type ItemThemePartType,
  type OverlayThemePartType,
} from "./theme/part-types.ts";

export {
  TRIGGERS_SCHEMA_VERSION,
  MAX_POPUP_TRIGGERS,
  PANEL_SIZES,
  defaultTriggers,
  validateTriggers,
  isSafeClickSelector,
  type PopupOpenTrigger,
  type PopupAdvancedRules,
  type TriggersDoc,
  type TriggersValidation,
} from "./theme/triggers.ts";

export {
  TRIGGER_LIMITS,
  clampScrollPercent,
  deviceForWidth,
  POPUP_DEVICES,
  DEVICES,
  type Device,
  EDITOR_DEVICES,
  type EditorDevice,
  WIDE_MIN_PX,
  WIDE_PREVIEW_PX,
  STYLE_DEVICES,
  type StyleDevice,
  DEVICE_MEDIA,
  DEVICE_PREVIEW_PX,
  matchesPopupDevices,
  withinShowTimes,
  MAX_URL_PARAM_RULES,
  URL_PARAM_NAME,
  type UrlParamRule,
  type PopupDevice,
} from "./theme/popup-rules.ts";

export { stickyFrameCss, wrapThemePart, type StickyFrame } from "./theme/part-wrapper.ts";

export {
  POPUP_CHROME_CSS,
  wrapPopupMarkup,
  type ChromeLabels,
  type PopupPublicConfig,
} from "./theme/popup-markup.ts";

export {
  FLOAT_EDGES,
  defaultFloatSettings,
  validateFloatSettings,
  FLOAT_CHROME_CSS,
  floatHasOwnSurface,
  wrapFloatMarkup,
  type FloatEdge,
  type FloatSettings,
  type FloatValidation,
} from "./theme/float.ts";

export {
  SAMPLE_POST,
  portableTextToVNodes,
  collectLoopItemPartIds,
  collectSectionPartIds,
  collectCollectionLoops,
  loopPermalink,
  parseLoopFilter,
  type CollectionLoop,
  resolvePostForRender,
  resolvePostsForLoop,
  type ThemePostFields,
  type ThemeDynamicData,
} from "./theme/dynamic.ts";
export {
  archivePagePath,
  archivePageTitle,
  DEFAULT_PER_PAGE,
  loopPerPage,
  paginationArchiveTitle,
  paginationTitleText,
  MAX_ARCHIVE_PAGE,
  paginationItems,
  splitArchivePage,
  type ArchivePagination,
  type PaginationItem,
} from "./theme/pagination.ts";
export {
  DEFAULT_IMAGE_FIELD,
  automaticImageField,
  entryImageValue,
  imageFieldsOf,
  mediaUrlOf,
} from "./theme/media-value.ts";

export { layoutHasMenuDropdown, layoutHasTabs } from "./tabs/presence.ts";
export {
  CLIPBOARD_FORMAT,
  CLIPBOARD_VERSION,
  CLIP_REASONS,
  applyStyle,
  clipStyle,
  droppedNotice,
  elementClip,
  encodeClip,
  pasteNode,
  pastePlace,
  peekClipKind,
  prepareElement,
  prepareStyle,
  readClip,
  styleClip,
  styleOf,
  type Clip,
  type ClipEnvelope,
  type CopiedStyle,
  type Dropped,
  type PasteMode,
  type ReadClip,
} from "./clipboard.ts";
export {
  layoutScripts,
  nodeScript,
  SCRIPT_BYTES,
  SCRIPT_LABELS,
  typeMayAddScript,
  type PageScript,
} from "./perf/scripts.ts";
export {
  measurePage,
  PERF_BUDGETS,
  type PerfKind,
  type PerfReport,
  type SectionWeight,
} from "./perf/meter.ts";
export {
  abCookieName,
  collectAbTests,
  loneAbTests,
  pickArm,
  variantShows,
  type AbArm,
  type AbTest,
} from "./audience/variants.ts";
export {
  audienceShows,
  audienceSummary,
  clockIn,
  deviceFromUserAgent,
  layoutUsesAudience,
  layoutUsesVisitorRule,
  type VisitorInfo,
} from "./audience/rules.ts";
export {
  changedIds,
  diffElementIds,
  diffSections,
  restoreSection,
  type SectionChange,
} from "./history/diff.ts";
export {
  applyTokens,
  DEFAULT_FLUID_RANGE,
  fluidClamp,
  SCALE_RATIOS,
  spaceScale,
  typeScale,
  type ScaleInput,
} from "./design/tokens.ts";
export {
  applyA11yFix,
  applyAllA11yFixes,
  auditPage,
  contrastRatio,
  type A11yIssue,
  type A11yReport,
} from "./a11y/audit.ts";
export {
  defaultTagFor,
  inheritedStyle,
  traceStyle,
  type StyleSource,
  type StyleTrace,
  type TraceDevice,
} from "./css/trace.ts";
export { MOTION_EFFECTS, MOTION_LIMITS, type MotionEffect } from "./schema/motion.ts";
export {
  recipeNode,
  SECTION_RECIPES,
  siteTokens,
  type RecipeId,
  type RecipeTokens,
} from "./recipes/index.ts";
export {
  PAGE_TEMPLATES,
  SECTION_TEMPLATES,
  TEMPLATE_FALLBACKS,
  pageTemplate,
  resolveTemplateNode,
  sectionTemplate,
  templatePageLayout,
  templateSectionNode,
  type PageTemplate,
  type SectionTemplate,
} from "./templates/index.ts";
export {
  decodeSharedPage,
  encodeSharedPage,
  LONG_LINK_CHARS,
  PLAYGROUND_URL,
  sharedFromHash,
  shareUrl,
  type SharedPage,
  type ShareRead,
} from "./share/link.ts";
export { canvasStyleUrls, MAX_CANVAS_STYLES } from "./canvas-styles.ts";
export { canvasCollectionSlugs, MAX_CANVAS_COLLECTIONS } from "./canvas-collections.ts";
export {
  IMAGE_EDIT_CURVE_POINTS_MAX,
  IMAGE_EDIT_FORMATS,
  IMAGE_EDIT_RECIPE_MAX_BYTES,
  ImageEdit,
  ImageEditOutput,
  ImageEditRecipe,
} from "./image-edit/schema.ts";
export { summarizeImageEdit } from "./image-edit/summary.ts";
export { boxLinkHeldBack } from "./render/extras.ts";
export {
  classMergeNotice,
  insertSavedSection,
  MAX_SAVED_SECTIONS,
  mergeSectionClasses,
  remapClassIds,
  prepareSavedSection,
  readSavedSection,
  SAVED_SECTION_NAME_MAX,
  SAVED_SECTION_REASONS,
  savedSectionName,
  savedSectionRecord,
  snapshotSection,
  type ClassMerge,
  type PreparedSection,
  type SavedSection,
  type SavedSectionRecord,
  type SavedSectionSummary,
  syncedPartLayout,
} from "./saved-sections.ts";
export { portableTextToLayout } from "./portable-text.ts";
export {
  type ElementorImport,
  type ImportedForm,
  type ImportedFormField,
  type ImportNote,
  type ImportOptions,
  importElementor,
  MAX_IMPORT_CHARS,
} from "./import/elementor/index.ts";
export { type HtmlImport, importHtml, MAX_HTML_IMPORT_CHARS } from "./import/html/index.ts";

export {
  EXTENSION_API_VERSION,
  EXTENSION_PLACEHOLDER_TEXT,
  EXTENSION_PLACEHOLDER_CSS,
  defineExtension,
  rememberExtensions,
  listedExtensionManifests,
  liveExtension,
  liveElement,
  clearExtensions,
  manifestsFromOptions,
  isExtensionType,
  parseExtensionType,
  extensionType,
  extensionNamespaceIssue,
  extensionIdIssue,
  extensionNameIssue,
  validateExtensionProps,
  schemaDefaults,
  safeExtensionOutput,
  renderExtensionNode,
  syncSourceValues,
  extensionPlaceholderLabel,
  extensionPlaceholderVNode,
  normalizeExtension,
  extensionOutputKey,
  rememberExtensionManifests,
  type EmVBExtension,
  type ExtensionManifest,
  type ExtensionElement,
  type ExtensionPanel,
  type ExtensionSource,
  type ExtensionPropSchema,
  type ExtensionField,
  type ExtensionElementManifest,
  type ExtensionPanelManifest,
  type ExtensionSourceManifest,
  type ExtensionRenderContext,
} from "./extensions/index.ts";
export {
  ProposalTarget,
  readProposal,
  applyProposal,
  type Proposal,
  type ProposalBase,
  type ProposalRecord,
  type ProposalRefusal,
} from "./proposals.ts";
export {
  hasFormat,
  type MarkFormat,
  setFormat,
  unsetFormat,
  withShiftedMarks,
} from "./text-marks.ts";

export { type BreadcrumbParent, type BreadcrumbTrail } from "./theme/breadcrumbs.ts";
