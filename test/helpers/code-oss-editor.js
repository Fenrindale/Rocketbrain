'use strict';

// The text editor of the pinned Code OSS in a page, with the services around it as far as it asks for them. For what stands in the text or
// beside it, where a double of the editor would only repeat what the test believes. Needs ROCKETBRAIN_CODEOSS_SOURCE.

const { codeOssBundle } = require('./code-oss-bundle');

const SCRIPT = `
import { CodeEditorWidget } from './editor/browser/widget/codeEditor/codeEditorWidget.js';
import { ICodeEditorService } from './editor/browser/services/codeEditorService.js';
import { EditorOption } from './editor/common/config/editorOptions.js';
import { TokenizationRegistry } from './editor/common/languages.js';
import { ILanguageService } from './editor/common/languages/language.js';
import { ILanguageConfigurationService, LanguageConfigurationService } from './editor/common/languages/languageConfigurationRegistry.js';
import { TextModel } from './editor/common/model/textModel.js';
import { ILanguageFeaturesService } from './editor/common/services/languageFeatures.js';
import { LanguageFeaturesService } from './editor/common/services/languageFeaturesService.js';
import { LanguageService } from './editor/common/services/languageService.js';
import { IAccessibilityService } from './platform/accessibility/common/accessibility.js';
import { ICommandService } from './platform/commands/common/commands.js';
import { IConfigurationService } from './platform/configuration/common/configuration.js';
import { IContextKeyService } from './platform/contextkey/common/contextkey.js';
import { ContextKeyService } from './platform/contextkey/browser/contextKeyService.js';
import { InstantiationService } from './platform/instantiation/common/instantiationService.js';
import { ServiceCollection } from './platform/instantiation/common/serviceCollection.js';
import { IKeybindingService } from './platform/keybinding/common/keybinding.js';
import { ILogService } from './platform/log/common/log.js';
import { INotificationService } from './platform/notification/common/notification.js';
import { IThemeService } from './platform/theme/common/themeService.js';
import { ITreeSitterLibraryService } from './editor/common/services/treeSitter/treeSitterLibraryService.js';
import { IUndoRedoService } from './platform/undoRedo/common/undoRedo.js';
import { UndoRedoService } from './platform/undoRedo/common/undoRedoService.js';
import { IUserInteractionService } from './platform/userInteraction/browser/userInteractionService.js';
import { UserInteractionService } from './platform/userInteraction/browser/userInteractionServiceImpl.js';
import { URI } from './base/common/uri.js';
export { EditorOption, TokenizationRegistry, URI };
/** A service that answers nothing: an event nobody hears, or a function without a result. */
const loose = (own = {}) => new Proxy(own, { get: (target, key) => key in target ? target[key] : typeof key === 'symbol' || key === 'then' ? undefined : /^on(?:Did|Will)[A-Z]/u.test(key) ? () => ({ dispose() {} }) : () => undefined });
const configuration = loose({ getValue: () => undefined }), services = new ServiceCollection();
const instantiation = new InstantiationService(services, true);
const languages = new LanguageService(false), contexts = new ContextKeyService(configuration);
for (const [id, service] of [[ICodeEditorService, loose()], [ICommandService, loose()], [IConfigurationService, configuration], [IContextKeyService, contexts], [INotificationService, loose()], [IKeybindingService, loose()], [ILogService, loose()], [IAccessibilityService, loose({ isScreenReaderOptimized: () => false, isMotionReduced: () => true })], [IUserInteractionService, new UserInteractionService()],
  [IThemeService, loose({ getColorTheme: () => loose({ type: 'dark', getColor: () => undefined, semanticHighlighting: false }) })], [ILanguageFeaturesService, new LanguageFeaturesService()], [ILanguageService, languages], [ITreeSitterLibraryService, loose({ supportsLanguage: () => false })], [IUndoRedoService, new UndoRedoService(loose(), loose())], [ILanguageConfigurationService, new LanguageConfigurationService(configuration, languages)]]) services.set(id, service);
export const languageOf = id => languages.registerLanguage({ id });
export const textModel = (text, language, address) => instantiation.createInstance(TextModel, text, language, TextModel.DEFAULT_CREATION_OPTIONS, URI.parse(address));
export const editorIn = (node, options = {}) => instantiation.createInstance(CodeEditorWidget, node, { automaticLayout: false, minimap: { enabled: false }, scrollBeyondLastLine: false, smoothScrolling: false, fontFamily: 'monospace', fontSize: 13, lineHeight: 22, glyphMargin: true, editContext: false, ...options }, { contributions: [] });
`;

/** The script of a page: code.textModel, code.editorIn, code.languageOf, code.EditorOption, code.TokenizationRegistry and code.URI. `more` stands behind it and sees the services. */
const editorScript = ({ more = '', ...options } = {}) => codeOssBundle(SCRIPT + more, { own: /^(?:editor|platform|nls|amdX)/u, ...options });
/** Where the parts of the editor stand. The checkout has no style sheets. */
const editorStyles = `
.monaco-editor { position: relative; overflow: visible; background: #191a1c; color: #bcbec4; font-family: "Segoe UI", sans-serif; }
.monaco-editor .overflow-guard { position: relative; overflow: hidden; }
.monaco-editor .view-overlays, .monaco-editor .margin-view-overlays, .monaco-editor .glyph-margin { position: absolute; top: 0; }
.monaco-editor .view-lines { white-space: nowrap; cursor: text; }
.monaco-editor .view-line { position: absolute; width: 100%; }
.monaco-editor .view-line > span { position: absolute; top: 0; bottom: 0; }
.monaco-editor .line-numbers { position: absolute; text-align: right; display: inline-block; box-sizing: border-box; }
.monaco-editor .margin-view-overlays > div { position: absolute; width: 100%; }
.monaco-editor .glyph-margin-widgets .cgmr { position: absolute; display: flex; align-items: center; justify-content: center; }
.monaco-editor .inputarea { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; outline: none; resize: none; opacity: 0; }
.monaco-editor .cursors-layer { position: absolute; top: 0; } .monaco-editor .cursors-layer > .cursor { position: absolute; }
.monaco-scrollable-element > .scrollbar { opacity: 0; }
`;
module.exports = { editorScript, editorStyles };
