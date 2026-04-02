// ==UserScript==
// @name         LINUX DO 帖子下载为 Markdown
// @namespace    https://linux.do/
// @version      1.0.0
// @description  在 linux.do 帖子页面添加下载按钮，将主楼及所有回复导出为 Markdown 文件
// @author       mengma
// @match        *://linux.do/t/topic/*
// @license      MIT
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // -------------------------------------------------------------------------
    // TurndownService (HTML -> Markdown) + GFM 插件，内嵌精简版
    // 参考 https://github.com/mixmark-io/turndown
    // -------------------------------------------------------------------------

    var turndownPluginGfm = (function (exports) {
        var highlightRegExp = /highlight-(?:text|source)-([a-z0-9]+)/;

        function highlightedCodeBlock(turndownService) {
            turndownService.addRule('highlightedCodeBlock', {
                filter: function (node) {
                    var firstChild = node.firstChild;
                    return (
                        node.nodeName === 'DIV' &&
                        highlightRegExp.test(node.className) &&
                        firstChild &&
                        firstChild.nodeName === 'PRE'
                    );
                },
                replacement: function (content, node, options) {
                    var className = node.className || '';
                    var language = (className.match(highlightRegExp) || [null, ''])[1];
                    return (
                        '\n\n' + options.fence + language + '\n' +
                        node.firstChild.textContent +
                        '\n' + options.fence + '\n\n'
                    );
                }
            });
        }

        function strikethrough(turndownService) {
            turndownService.addRule('strikethrough', {
                filter: ['del', 's', 'strike'],
                replacement: function (content) {
                    return '~~' + content + '~~';
                }
            });
        }

        var indexOf = Array.prototype.indexOf;
        var every = Array.prototype.every;
        var rules = {};

        rules.tableCell = {
            filter: ['th', 'td'],
            replacement: function (content, node) {
                return cell(content, node);
            }
        };

        rules.tableRow = {
            filter: 'tr',
            replacement: function (content, node) {
                var borderCells = '';
                var alignMap = { left: ':--', right: '--:', center: ':-:' };
                if (isHeadingRow(node)) {
                    for (var i = 0; i < node.childNodes.length; i++) {
                        var border = '---';
                        var align = (
                            node.childNodes[i].getAttribute('align') || ''
                        ).toLowerCase();
                        if (align) border = alignMap[align] || border;
                        borderCells += cell(border, node.childNodes[i]);
                    }
                }
                return '\n' + content + (borderCells ? '\n' + borderCells : '');
            }
        };

        rules.table = {
            filter: function (node) {
                return node.nodeName === 'TABLE' && isHeadingRow(node.rows[0]);
            },
            replacement: function (content) {
                content = content.replace('\n\n', '\n');
                return '\n\n' + content + '\n\n';
            }
        };

        rules.tableSection = {
            filter: ['thead', 'tbody', 'tfoot'],
            replacement: function (content) { return content; }
        };

        function isHeadingRow(tr) {
            if (!tr) return false;
            var parentNode = tr.parentNode;
            return (
                parentNode.nodeName === 'THEAD' ||
                (
                    parentNode.firstChild === tr &&
                    (parentNode.nodeName === 'TABLE' || isFirstTbody(parentNode)) &&
                    every.call(tr.childNodes, function (n) { return n.nodeName === 'TH'; })
                )
            );
        }

        function isFirstTbody(element) {
            var previousSibling = element.previousSibling;
            return (
                element.nodeName === 'TBODY' && (
                    !previousSibling ||
                    (
                        previousSibling.nodeName === 'THEAD' &&
                        /^\s*$/i.test(previousSibling.textContent)
                    )
                )
            );
        }

        function cell(content, node) {
            var index = indexOf.call(node.parentNode.childNodes, node);
            var prefix = ' ';
            if (index === 0) prefix = '| ';
            return prefix + content + ' |';
        }

        function tables(turndownService) {
            turndownService.keep(function (node) {
                return node.nodeName === 'TABLE' && !isHeadingRow(node.rows[0]);
            });
            for (var key in rules) turndownService.addRule(key, rules[key]);
        }

        function taskListItems(turndownService) {
            turndownService.addRule('taskListItems', {
                filter: function (node) {
                    return node.type === 'checkbox' && node.parentNode.nodeName === 'LI';
                },
                replacement: function (content, node) {
                    return (node.checked ? '[x]' : '[ ]') + ' ';
                }
            });
        }

        function gfm(turndownService) {
            turndownService.use([
                highlightedCodeBlock,
                strikethrough,
                tables,
                taskListItems
            ]);
        }

        exports.gfm = gfm;
        return exports;
    }({}));

    // -------------------------------------------------------------------------
    // TurndownService 核心 (精简版)
    // -------------------------------------------------------------------------

    var TurndownService = (function () {
        function extend(destination) {
            for (var i = 1; i < arguments.length; i++) {
                var source = arguments[i];
                for (var key in source) {
                    if (source.hasOwnProperty(key)) destination[key] = source[key];
                }
            }
            return destination;
        }

        function repeat(character, count) {
            return Array(count + 1).join(character);
        }

        function trimLeadingNewlines(string) {
            return string.replace(/^\n*/, '');
        }

        function trimTrailingNewlines(string) {
            var indexEnd = string.length;
            while (indexEnd > 0 && string[indexEnd - 1] === '\n') indexEnd--;
            return string.substring(0, indexEnd);
        }

        var blockElements = [
            'ADDRESS', 'ARTICLE', 'ASIDE', 'AUDIO', 'BLOCKQUOTE', 'BODY', 'CANVAS',
            'CENTER', 'DD', 'DIR', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE',
            'FOOTER', 'FORM', 'FRAMESET', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER',
            'HGROUP', 'HR', 'HTML', 'ISINDEX', 'LI', 'MAIN', 'MENU', 'NAV', 'NOFRAMES',
            'NOSCRIPT', 'OL', 'OUTPUT', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD',
            'TFOOT', 'TH', 'THEAD', 'TR', 'UL'
        ];

        function isBlock(node) { return is(node, blockElements); }

        var voidElements = [
            'AREA', 'BASE', 'BR', 'COL', 'COMMAND', 'EMBED', 'HR', 'IMG', 'INPUT',
            'KEYGEN', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR'
        ];

        function isVoid(node) { return is(node, voidElements); }
        function hasVoid(node) { return has(node, voidElements); }

        var meaningfulWhenBlankElements = [
            'A', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TH', 'TD', 'IFRAME', 'SCRIPT',
            'AUDIO', 'VIDEO'
        ];

        function isMeaningfulWhenBlank(node) { return is(node, meaningfulWhenBlankElements); }
        function hasMeaningfulWhenBlank(node) { return has(node, meaningfulWhenBlankElements); }

        function is(node, tagNames) { return tagNames.indexOf(node.nodeName) >= 0; }

        function has(node, tagNames) {
            return (
                node.getElementsByTagName &&
                tagNames.some(function (tagName) {
                    return node.getElementsByTagName(tagName).length;
                })
            );
        }

        var defaultRules = {};

        defaultRules.paragraph = {
            filter: 'p',
            replacement: function (content) { return '\n\n' + content + '\n\n'; }
        };

        defaultRules.lineBreak = {
            filter: 'br',
            replacement: function (content, node, options) { return options.br + '\n'; }
        };

        defaultRules.heading = {
            filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
            replacement: function (content, node, options) {
                var hLevel = Number(node.nodeName.charAt(1));
                return '\n\n' + repeat('#', hLevel) + ' ' + content + '\n\n';
            }
        };

        defaultRules.blockquote = {
            filter: 'blockquote',
            replacement: function (content) {
                content = content.replace(/^\n+|\n+$/g, '');
                content = content.replace(/^/gm, '> ');
                return '\n\n' + content + '\n\n';
            }
        };

        defaultRules.list = {
            filter: ['ul', 'ol'],
            replacement: function (content, node) {
                var parent = node.parentNode;
                if (parent.nodeName === 'LI' && parent.lastElementChild === node) {
                    return '\n' + content;
                } else {
                    return '\n\n' + content + '\n\n';
                }
            }
        };

        defaultRules.listItem = {
            filter: 'li',
            replacement: function (content, node, options) {
                content = content
                    .replace(/^\n+/, '')
                    .replace(/\n+$/, '\n')
                    .replace(/\n/gm, '\n    ');
                var prefix = options.bulletListMarker + '   ';
                var parent = node.parentNode;
                if (parent.nodeName === 'OL') {
                    var start = parent.getAttribute('start');
                    var index = Array.prototype.indexOf.call(parent.children, node);
                    prefix = (start ? Number(start) + index : index + 1) + '.  ';
                }
                return prefix + content + (node.nextSibling && !/\n$/.test(content) ? '\n' : '');
            }
        };

        defaultRules.indentedCodeBlock = {
            filter: function (node, options) {
                return (
                    options.codeBlockStyle === 'indented' &&
                    node.nodeName === 'PRE' &&
                    node.firstChild &&
                    node.firstChild.nodeName === 'CODE'
                );
            },
            replacement: function (content, node) {
                return '\n\n    ' + node.firstChild.textContent.replace(/\n/g, '\n    ') + '\n\n';
            }
        };

        defaultRules.fencedCodeBlock = {
            filter: function (node, options) {
                return (
                    options.codeBlockStyle === 'fenced' &&
                    node.nodeName === 'PRE' &&
                    node.firstChild &&
                    node.firstChild.nodeName === 'CODE'
                );
            },
            replacement: function (content, node, options) {
                var className = node.firstChild.getAttribute('class') || '';
                var language = (className.match(/language-(\S+)/) || [null, ''])[1];
                var code = node.firstChild.textContent;
                var fenceChar = options.fence.charAt(0);
                var fenceSize = 3;
                var fenceInCodeRegex = new RegExp('^' + fenceChar + '{3,}', 'gm');
                var match;
                while ((match = fenceInCodeRegex.exec(code))) {
                    if (match[0].length >= fenceSize) {
                        fenceSize = match[0].length + 1;
                    }
                }
                var fence = repeat(fenceChar, fenceSize);
                return '\n\n' + fence + language + '\n' + code.replace(/\n$/, '') + '\n' + fence + '\n\n';
            }
        };

        defaultRules.horizontalRule = {
            filter: 'hr',
            replacement: function (content, node, options) { return '\n\n' + options.hr + '\n\n'; }
        };

        defaultRules.inlineLink = {
            filter: function (node, options) {
                return (
                    options.linkStyle === 'inlined' &&
                    node.nodeName === 'A' &&
                    node.getAttribute('href')
                );
            },
            replacement: function (content, node) {
                var href = node.getAttribute('href');
                if (href.startsWith('/')) href = 'https://linux.do' + href;
                var title = cleanAttribute(node.getAttribute('title'));
                if (title) title = ' "' + title + '"';
                return '[' + content + '](' + href + title + ')';
            }
        };

        defaultRules.referenceLink = {
            filter: function (node, options) {
                return (
                    options.linkStyle === 'referenced' &&
                    node.nodeName === 'A' &&
                    node.getAttribute('href')
                );
            },
            replacement: function (content, node, options) {
                var href = node.getAttribute('href');
                if (href.startsWith('/')) href = 'https://linux.do' + href;
                var title = cleanAttribute(node.getAttribute('title'));
                if (title) title = ' "' + title + '"';
                var id = this.references.length + 1;
                var replacement = '[' + content + '][' + id + ']';
                var reference = '[' + id + ']: ' + href + title;
                this.references.push(reference);
                return replacement;
            },
            references: [],
            append: function () {
                var references = '';
                if (this.references.length) {
                    references = '\n\n' + this.references.join('\n') + '\n\n';
                    this.references = [];
                }
                return references;
            }
        };

        defaultRules.emphasis = {
            filter: ['em', 'i'],
            replacement: function (content, node, options) {
                if (!content.trim()) return '';
                return options.emDelimiter + content + options.emDelimiter;
            }
        };

        defaultRules.strong = {
            filter: ['strong', 'b'],
            replacement: function (content, node, options) {
                if (!content.trim()) return '';
                return options.strongDelimiter + content + options.strongDelimiter;
            }
        };

        defaultRules.code = {
            filter: function (node) {
                var hasSiblings = node.previousSibling || node.nextSibling;
                var isCodeBlock = node.parentNode.nodeName === 'PRE' && !hasSiblings;
                return node.nodeName === 'CODE' && !isCodeBlock;
            },
            replacement: function (content) {
                if (!content) return '';
                content = content.replace(/\r?\n|\r/g, ' ');
                var extraSpace = /^`|^ .*?[^ ].* $|`$/.test(content) ? ' ' : '';
                var delimiter = '`';
                var matches = content.match(/`+/gm) || [];
                while (matches.indexOf(delimiter) !== -1) delimiter = delimiter + '`';
                return delimiter + extraSpace + content + extraSpace + delimiter;
            }
        };

        defaultRules.image = {
            filter: 'img',
            replacement: function (content, node) {
                var alt = cleanAttribute(node.getAttribute('alt'));
                var src = node.getAttribute('src') || '';
                if (src.startsWith('/')) src = 'https://linux.do' + src;
                var title = cleanAttribute(node.getAttribute('title'));
                var titlePart = title ? ' "' + title + '"' : '';
                return src ? '![' + alt + '](' + src + titlePart + ')' : '';
            }
        };

        function cleanAttribute(attribute) {
            return attribute ? attribute.replace(/(\n+\s*)+/g, '\n') : '';
        }

        // Rules 管理
        function Rules(options) {
            this.options = options;
            this._keep = [];
            this._remove = [];
            this.blankRule = { replacement: options.blankReplacement };
            this.keepReplacement = options.keepReplacement;
            this.defaultRule = { replacement: options.defaultReplacement };
            this.array = [];
            for (var key in options.rules) this.array.push(options.rules[key]);
        }

        Rules.prototype = {
            add: function (key, rule) { this.array.unshift(rule); },
            keep: function (filter) {
                this._keep.unshift({ filter: filter, replacement: this.keepReplacement });
            },
            remove: function (filter) {
                this._remove.unshift({ filter: filter, replacement: function () { return ''; } });
            },
            forNode: function (node) {
                if (node.isBlank) return this.blankRule;
                var rule;
                if ((rule = findRule(this.array, node, this.options))) return rule;
                if ((rule = findRule(this._keep, node, this.options))) return rule;
                if ((rule = findRule(this._remove, node, this.options))) return rule;
                return this.defaultRule;
            },
            forEach: function (fn) {
                for (var i = 0; i < this.array.length; i++) fn(this.array[i], i);
            }
        };

        function findRule(rules, node, options) {
            for (var i = 0; i < rules.length; i++) {
                var rule = rules[i];
                if (filterValue(rule, node, options)) return rule;
            }
        }

        function filterValue(rule, node, options) {
            var filter = rule.filter;
            if (typeof filter === 'string') {
                if (filter === node.nodeName.toLowerCase()) return true;
            } else if (Array.isArray(filter)) {
                if (filter.indexOf(node.nodeName.toLowerCase()) > -1) return true;
            } else if (typeof filter === 'function') {
                if (filter.call(rule, node, options)) return true;
            }
        }

        // 空白折叠
        function collapseWhitespace(options) {
            var element = options.element;
            var isBlockFn = options.isBlock;
            var isVoidFn = options.isVoid;
            var isPre = options.isPre || function (node) { return node.nodeName === 'PRE'; };
            if (!element.firstChild || isPre(element)) return;
            var prevText = null;
            var keepLeadingWs = false;
            var prev = null;
            var node = next(prev, element, isPre);
            while (node !== element) {
                if (node.nodeType === 3 || node.nodeType === 4) {
                    var text = node.data.replace(/[ \r\n\t]+/g, ' ');
                    if ((!prevText || / $/.test(prevText.data)) && !keepLeadingWs && text[0] === ' ') {
                        text = text.substr(1);
                    }
                    if (!text) { node = removeNode(node); continue; }
                    node.data = text;
                    prevText = node;
                } else if (node.nodeType === 1) {
                    if (isBlockFn(node) || node.nodeName === 'BR') {
                        if (prevText) prevText.data = prevText.data.replace(/ $/, '');
                        prevText = null;
                        keepLeadingWs = false;
                    } else if (isVoidFn(node) || isPre(node)) {
                        prevText = null;
                        keepLeadingWs = true;
                    } else if (prevText) {
                        keepLeadingWs = false;
                    }
                } else {
                    node = removeNode(node);
                    continue;
                }
                var nextNode = next(prev, node, isPre);
                prev = node;
                node = nextNode;
            }
            if (prevText) {
                prevText.data = prevText.data.replace(/ $/, '');
                if (!prevText.data) removeNode(prevText);
            }
        }

        function removeNode(node) {
            var n = node.nextSibling || node.parentNode;
            node.parentNode.removeChild(node);
            return n;
        }

        function next(prev, current, isPre) {
            if ((prev && prev.parentNode === current) || isPre(current)) {
                return current.nextSibling || current.parentNode;
            }
            return current.firstChild || current.nextSibling || current.parentNode;
        }

        function RootNode(input, options) {
            var root;
            if (typeof input === 'string') {
                var doc = new DOMParser().parseFromString(
                    '<x-turndown id="turndown-root">' + input + '</x-turndown>',
                    'text/html'
                );
                root = doc.getElementById('turndown-root');
            } else {
                root = input.cloneNode(true);
            }
            collapseWhitespace({
                element: root,
                isBlock: isBlock,
                isVoid: isVoid,
                isPre: options.preformattedCode ? isPreOrCode : null
            });
            return root;
        }

        function isPreOrCode(node) {
            return node.nodeName === 'PRE' || node.nodeName === 'CODE';
        }

        function NodeObj(node, options) {
            node.isBlock = isBlock(node);
            node.isCode = node.nodeName === 'CODE' || node.parentNode.isCode;
            node.isBlank = isBlankNode(node);
            node.flankingWhitespace = flankingWhitespace(node, options);
            return node;
        }

        function isBlankNode(node) {
            return (
                !isVoid(node) &&
                !isMeaningfulWhenBlank(node) &&
                /^\s*$/i.test(node.textContent) &&
                !hasVoid(node) &&
                !hasMeaningfulWhenBlank(node)
            );
        }

        function flankingWhitespace(node, options) {
            if (node.isBlock || (options.preformattedCode && node.isCode)) {
                return { leading: '', trailing: '' };
            }
            var edges = edgeWhitespace(node.textContent);
            if (edges.leadingAscii && isFlankedByWhitespace('left', node, options)) {
                edges.leading = edges.leadingNonAscii;
            }
            if (edges.trailingAscii && isFlankedByWhitespace('right', node, options)) {
                edges.trailing = edges.trailingNonAscii;
            }
            return { leading: edges.leading, trailing: edges.trailing };
        }

        function edgeWhitespace(string) {
            var m = string.match(/^(([ \t\r\n]*)(\s*))(?:(?=\S)[\s\S]*\S)?((\s*?)([ \t\r\n]*))$/);
            return {
                leading: m[1], leadingAscii: m[2], leadingNonAscii: m[3],
                trailing: m[4], trailingNonAscii: m[5], trailingAscii: m[6]
            };
        }

        function isFlankedByWhitespace(side, node, options) {
            var sibling = side === 'left' ? node.previousSibling : node.nextSibling;
            var regExp = side === 'left' ? / $/ : /^ /;
            if (sibling) {
                if (sibling.nodeType === 3) return regExp.test(sibling.nodeValue);
                if (options.preformattedCode && sibling.nodeName === 'CODE') return false;
                if (sibling.nodeType === 1 && !isBlock(sibling)) return regExp.test(sibling.textContent);
            }
        }

        var reduce = Array.prototype.reduce;
        var escapes = [
            [/\\/g, '\\\\'], [/\*/g, '\\*'], [/^-/g, '\\-'], [/^\+ /g, '\\+ '],
            [/^(=+)/g, '\\$1'], [/^(#{1,6}) /g, '\\$1 '], [/`/g, '\\`'],
            [/^~~~/g, '\\~~~'], [/\[/g, '\\['], [/\]/g, '\\]'],
            [/^>/g, '\\>'], [/_/g, '\\_'], [/^(\d+)\. /g, '$1\\. ']
        ];

        function TurndownService(options) {
            if (!(this instanceof TurndownService)) return new TurndownService(options);
            var defaults = {
                rules: defaultRules,
                headingStyle: 'atx',
                hr: '---',
                bulletListMarker: '-',
                codeBlockStyle: 'fenced',
                fence: '```',
                emDelimiter: '*',
                strongDelimiter: '**',
                linkStyle: 'inlined',
                linkReferenceStyle: 'full',
                br: '  ',
                preformattedCode: false,
                blankReplacement: function (content, node) { return node.isBlock ? '\n\n' : ''; },
                keepReplacement: function (content, node) {
                    return node.isBlock ? '\n\n' + node.outerHTML + '\n\n' : node.outerHTML;
                },
                defaultReplacement: function (content, node) {
                    return node.isBlock ? '\n\n' + content + '\n\n' : content;
                }
            };
            this.options = extend({}, defaults, options);
            this.rules = new Rules(this.options);
        }

        TurndownService.prototype = {
            turndown: function (input) {
                if (typeof input !== 'string' && !(input && input.nodeType)) {
                    throw new TypeError('input is not a string or DOM node');
                }
                if (input === '') return '';
                var output = process.call(this, new RootNode(input, this.options));
                return postProcess.call(this, output);
            },
            use: function (plugin) {
                if (Array.isArray(plugin)) {
                    for (var i = 0; i < plugin.length; i++) this.use(plugin[i]);
                } else if (typeof plugin === 'function') {
                    plugin(this);
                }
                return this;
            },
            addRule: function (key, rule) { this.rules.add(key, rule); return this; },
            keep: function (filter) { this.rules.keep(filter); return this; },
            remove: function (filter) { this.rules.remove(filter); return this; },
            escape: function (string) {
                return escapes.reduce(function (acc, esc) {
                    return acc.replace(esc[0], esc[1]);
                }, string);
            }
        };

        function process(parentNode) {
            var self = this;
            return reduce.call(parentNode.childNodes, function (output, node) {
                node = new NodeObj(node, self.options);
                var replacement = '';
                if (node.nodeType === 3) {
                    replacement = node.isCode ? node.nodeValue : self.escape(node.nodeValue);
                } else if (node.nodeType === 1) {
                    replacement = replacementForNode.call(self, node);
                }
                return join(output, replacement);
            }, '');
        }

        function postProcess(output) {
            var self = this;
            this.rules.forEach(function (rule) {
                if (typeof rule.append === 'function') {
                    output = join(output, rule.append(self.options));
                }
            });
            return output.replace(/^[\t\r\n]+/, '').replace(/[\t\r\n\s]+$/, '');
        }

        function replacementForNode(node) {
            var rule = this.rules.forNode(node);
            var content = process.call(this, node);
            var whitespace = node.flankingWhitespace;
            if (whitespace.leading || whitespace.trailing) content = content.trim();
            return whitespace.leading + rule.replacement(content, node, this.options) + whitespace.trailing;
        }

        function join(output, replacement) {
            var s1 = trimTrailingNewlines(output);
            var s2 = trimLeadingNewlines(replacement);
            var nls = Math.max(output.length - s1.length, replacement.length - s2.length);
            var separator = '\n\n'.substring(0, nls);
            return s1 + separator + s2;
        }

        return TurndownService;
    }());

    // -------------------------------------------------------------------------
    // Discourse 特定的自定义 Turndown 规则
    // -------------------------------------------------------------------------

    function addDiscourseRules(turndownService) {
        // 处理 Discourse 的 details/summary (折叠块)
        turndownService.addRule('discourseDetails', {
            filter: function (node) {
                return node.nodeName === 'DETAILS';
            },
            replacement: function (content, node) {
                var summary = node.querySelector('summary');
                var summaryText = summary ? summary.textContent.trim() : '详情';
                var bodyContent = content.replace(summaryText, '').trim();
                return '\n\n<details>\n<summary>' + summaryText + '</summary>\n\n' + bodyContent + '\n\n</details>\n\n';
            }
        });

        // 移除 Discourse 的用户头像、按钮等无关元素
        turndownService.remove(function (node) {
            if (!node.className) return false;
            var cls = node.className;
            if (typeof cls !== 'string') return false;
            return (
                cls.includes('avatar') ||
                cls.includes('btn') ||
                cls.includes('post-action') ||
                cls.includes('topic-map') ||
                cls.includes('post-menu-area') ||
                cls.includes('who-liked')
            );
        });

        // 移除 script / style
        turndownService.remove(['script', 'style', 'noscript']);

        // 处理 Discourse 的 lightbox 图片
        turndownService.addRule('discourseLightbox', {
            filter: function (node) {
                return node.nodeName === 'A' && node.classList.contains('lightbox');
            },
            replacement: function (content, node) {
                var img = node.querySelector('img');
                if (!img) return content;
                var src = node.getAttribute('href') || img.getAttribute('src') || '';
                if (src.startsWith('/')) src = 'https://linux.do' + src;
                var alt = cleanAttr(img.getAttribute('alt'));
                return '![' + alt + '](' + src + ')';
            }
        });

        // 处理 Discourse @mention
        turndownService.addRule('discourseMention', {
            filter: function (node) {
                return node.nodeName === 'A' && node.classList.contains('mention');
            },
            replacement: function (content) {
                return content;
            }
        });

        // 处理 Discourse 的 hashtag 分类/标签链接
        turndownService.addRule('discourseHashtag', {
            filter: function (node) {
                return node.nodeName === 'A' && node.classList.contains('hashtag');
            },
            replacement: function (content) {
                return content;
            }
        });

        // 处理 Discourse emoji 图片
        turndownService.addRule('discourseEmoji', {
            filter: function (node) {
                return node.nodeName === 'IMG' && node.classList.contains('emoji');
            },
            replacement: function (content, node) {
                return node.getAttribute('alt') || node.getAttribute('title') || '';
            }
        });
    }

    function cleanAttr(attribute) {
        return attribute ? attribute.replace(/(\n+\s*)+/g, '\n') : '';
    }

    // -------------------------------------------------------------------------
    // 通过 Discourse JSON API 获取帖子数据
    // -------------------------------------------------------------------------

    function getTopicIdFromUrl() {
        var match = window.location.pathname.match(/\/t\/[^/]+\/(\d+)/);
        return match ? match[1] : null;
    }

    async function fetchAllPosts(topicId) {
        var url = '/t/topic/' + topicId + '.json';
        var resp = await fetch(url);
        if (!resp.ok) throw new Error('获取帖子失败: ' + resp.status);
        var data = await resp.json();

        var title = data.title || document.title;
        var categoryName = '';
        if (data.category_id) {
            try {
                var catResp = await fetch('/c/' + data.category_id + '/show.json');
                if (catResp.ok) {
                    var catData = await catResp.json();
                    categoryName = catData.category ? catData.category.name : '';
                }
            } catch (e) {
                // 忽略分类获取失败
            }
        }
        var tags = data.tags || [];
        var postStream = data.post_stream;
        var posts = postStream.posts || [];
        var allPostIds = postStream.stream || [];
        var loadedIds = new Set(posts.map(function (p) { return p.id; }));

        // 分批加载未加载的帖子
        var missingIds = allPostIds.filter(function (id) { return !loadedIds.has(id); });
        var batchSize = 20;
        for (var i = 0; i < missingIds.length; i += batchSize) {
            var batch = missingIds.slice(i, i + batchSize);
            var params = batch.map(function (id) { return 'post_ids[]=' + id; }).join('&');
            var batchUrl = '/t/' + topicId + '/posts.json?' + params;
            try {
                var batchResp = await fetch(batchUrl);
                if (batchResp.ok) {
                    var batchData = await batchResp.json();
                    if (batchData.post_stream && batchData.post_stream.posts) {
                        posts = posts.concat(batchData.post_stream.posts);
                    }
                }
            } catch (e) {
                console.error('加载帖子批次失败:', e);
            }
        }

        // 按 post_number 排序
        posts.sort(function (a, b) { return a.post_number - b.post_number; });

        return {
            title: title,
            category: categoryName,
            tags: tags,
            posts: posts,
            topicUrl: 'https://linux.do/t/topic/' + topicId
        };
    }

    // -------------------------------------------------------------------------
    // 将帖子数据转换为 Markdown
    // -------------------------------------------------------------------------

    function postsToMarkdown(topicData, mode) {
        var td = new TurndownService();
        td.use(turndownPluginGfm.gfm);
        addDiscourseRules(td);

        var lines = [];
        lines.push('# ' + topicData.title);
        lines.push('');

        var meta = [];
        if (topicData.category) meta.push('分类: ' + topicData.category);
        if (topicData.tags.length) meta.push('标签: ' + topicData.tags.join(', '));
        meta.push('链接: ' + topicData.topicUrl);
        lines.push('> ' + meta.join(' | '));
        lines.push('');

        var postsToRender = mode === 'first' ? [topicData.posts[0]] : topicData.posts;

        for (var i = 0; i < postsToRender.length; i++) {
            var post = postsToRender[i];
            if (!post || !post.cooked) continue;

            if (mode === 'all' && i > 0) {
                lines.push('---');
                lines.push('');
            }

            if (mode === 'all') {
                var author = post.username || '匿名';
                var date = post.created_at ? post.created_at.substring(0, 10) : '';
                var header = '## #' + post.post_number + ' ' + author;
                if (date) header += ' (' + date + ')';
                lines.push(header);
                lines.push('');
            }

            var html = post.cooked;
            var markdown = td.turndown(html);
            // 清理零宽字符
            markdown = markdown.replace(/[\u200b\u200c\u200d\ufeff]/g, '');
            lines.push(markdown);
            lines.push('');
        }

        lines.push('---');
        lines.push('');
        lines.push('本文转自 <' + topicData.topicUrl + '>');

        return lines.join('\n');
    }

    // -------------------------------------------------------------------------
    // 文件下载
    // -------------------------------------------------------------------------

    function downloadFile(filename, content) {
        var blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
    }

    // -------------------------------------------------------------------------
    // Toast 提示
    // -------------------------------------------------------------------------

    function showToast(msg, duration) {
        duration = duration || 3000;
        var toast = document.createElement('div');
        toast.textContent = msg;
        toast.style.cssText = [
            'padding: 8px 20px',
            'line-height: 36px',
            'text-align: center',
            'border-radius: 6px',
            'color: #fff',
            'position: fixed',
            'top: 50%',
            'left: 50%',
            'transform: translate(-50%, -50%)',
            'z-index: 99999999',
            'background: rgba(0,0,0,0.8)',
            'font-size: 14px',
            'white-space: nowrap',
            'pointer-events: none'
        ].join(';');
        document.body.appendChild(toast);
        setTimeout(function () {
            toast.style.transition = 'opacity 0.5s';
            toast.style.opacity = '0';
            setTimeout(function () { toast.remove(); }, 500);
        }, duration);
    }

    // -------------------------------------------------------------------------
    // UI 注入
    // -------------------------------------------------------------------------

    function injectUI() {
        // 注入 CSS (仿照 reference.js #zuihuitao 风格)
        var style = document.createElement('style');
        style.textContent = `
    #linuxdo-md-dl {
        position: fixed;
        top: 100px;
        left: 0;
        font-family: -apple-system, "Noto Sans", "Helvetica Neue", Helvetica, "Nimbus Sans L", Arial, "Liberation Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Source Han Sans SC", "Source Han Sans CN", "Microsoft YaHei", "Wenquanyi Micro Hei", "WenQuanYi Zen Hei", "ST Heiti", SimHei, "WenQuanYi Zen Hei Sharp", sans-serif;
        color: #222;
        user-select: none;
        z-index: 99999999;
    }

    #linuxdo-md-dl .md-trigger {
        display: inline-block;
        padding: 2em 1em;
        border-radius: 0 1em 1em 0;
        background: #fff;
        box-shadow: 0 0 3px 3px rgba(0, 0, 0, .05);
        cursor: pointer;
        writing-mode: vertical-rl;
        text-orientation: upright;
        white-space: nowrap;
        font-size: 14px;
        letter-spacing: .2em;
        transition: .3s;
    }

    #linuxdo-md-dl .md-trigger:hover {
        background: #fafafa;
    }

    #linuxdo-md-dl:hover .download-list {
        left: 3.5em;
    }

    #linuxdo-md-dl svg {
        width: 1.2em;
    }

    #linuxdo-md-dl .download-list {
        position: absolute;
        top: 50%;
        left: -300px;
        display: flex;
        flex-direction: column;
        list-style: none;
        background: #fff;
        padding: 0 1.6em;
        border-radius: 1em;
        transform: translateY(-50%);
        filter: drop-shadow(0 0 3px rgba(0, 0, 0, .05));
        transition: .6s;
    }

    #linuxdo-md-dl .download-list::before {
        content: '';
        position: absolute;
        width: 0;
        height: 0;
        border: 1em solid transparent;
        border-right-color: #fff;
        top: 50%;
        left: -2em;
        transform: translateY(-50%);
    }

    #linuxdo-md-dl .download-list li {
        display: flex;
        flex-direction: column;
        gap: .4em;
        padding: 1.6em 0;
    }

    #linuxdo-md-dl .download-list li:first-of-type {
        border-bottom: 1px solid #eee;
    }

    #linuxdo-md-dl .download-list li .export-text {
        white-space: nowrap;
        font-size: 14px;
        color: #888;
    }

    #linuxdo-md-dl .download-list li .download-btn {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: .2em;
        white-space: nowrap;
        text-align: center;
        padding: .4em;
        border-radius: 100vh;
        background: #eee;
        cursor: pointer;
        transition: .3s;
    }

    #linuxdo-md-dl .download-list li .download-btn:hover {
        background: #333;
        color: #fff;
    }

    #linuxdo-md-dl .download-list li .download-btn:hover svg {
        stroke: #fff;
    }
        `;
        document.head.appendChild(style);

        // 注入 HTML (仿照 reference.js 结构)
        var container = document.createElement('div');
        container.id = 'linuxdo-md-dl';

        var downloadSvg = '<svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M40.5178 34.3161C43.8044 32.005 45.2136 27.8302 44.0001 24C42.7866 20.1698 39.0705 18.0714 35.0527 18.0745H32.7317C31.2144 12.1613 26.2082 7.79572 20.1435 7.0972C14.0787 6.39868 8.21121 9.5118 5.38931 14.9253C2.56741 20.3388 3.37545 26.9317 7.42115 31.5035" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M24.0084 41L24 23" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M30.3638 34.6362L23.9998 41.0002L17.6358 34.6362" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        var folderSvg = '<svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 8C5 6.89543 5.89543 6 7 6H19L24 12H41C42.1046 12 43 12.8954 43 14V40C43 41.1046 42.1046 42 41 42H7C5.89543 42 5 41.1046 5 40V8Z" fill="none" stroke="#333" stroke-width="4" stroke-linejoin="round"/><path d="M30 28L23.9933 34L18 28.0134" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 20V34" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

        container.innerHTML =
            '<div class="md-trigger">' + folderSvg + '文档下载</div>' +
            '<ul class="download-list">' +
            '  <li>' +
            '    <span class="export-text">导出主楼为Markdown</span>' +
            '    <span class="download-btn" data-mode="first">' + downloadSvg + '下载</span>' +
            '  </li>' +
            '  <li>' +
            '    <span class="export-text">导出全部回复为Markdown</span>' +
            '    <span class="download-btn" data-mode="all">' + downloadSvg + '下载</span>' +
            '  </li>' +
            '</ul>';
        document.body.appendChild(container);

        // 绑定下载事件
        container.querySelectorAll('.download-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var mode = this.getAttribute('data-mode');
                try {
                    showToast('正在获取帖子数据...');
                    var topicId = getTopicIdFromUrl();
                    if (!topicId) throw new Error('无法从 URL 获取帖子 ID');

                    var topicData = await fetchAllPosts(topicId);
                    var markdown = postsToMarkdown(topicData, mode);
                    var safeTitle = topicData.title.replace(/[\\/:*?"<>|]/g, '_');
                    downloadFile(safeTitle + '.md', markdown);
                    showToast('文件 ' + safeTitle + '.md 已开始下载~');
                } catch (err) {
                    showToast('下载失败: ' + err.message);
                    console.error(err);
                }
            });
        });
    }

    // -------------------------------------------------------------------------
    // 入口
    // -------------------------------------------------------------------------

    injectUI();

})();
