import fs from 'fs';
import path from 'path';
import { API } from 'typescript/sync';
import { ScriptKind, SyntaxKind } from 'typescript/ast';
import {
  isBinaryExpression,
  isJsxExpression,
  isNoSubstitutionTemplateLiteral,
  isStringLiteral,
} from 'typescript/ast/is';

const filesToAudit = [
  'src/components/developments/DevelopmentApprovalsTab.tsx',
  'src/components/developments/DevelopmentCostStackTab.tsx',
  'src/components/developments/DevelopmentFinanceTab.tsx',
  'src/components/developments/DevelopmentKpiBanner.tsx',
  'src/components/developments/DevelopmentProjectModal.tsx',
  'src/components/developments/DevelopmentUnitInventoryTab.tsx',
  'src/components/proposal/DevelopmentFeasibilitySection.tsx',
  'src/app/auctions/page.tsx',
  'src/components/auctions/AuctionListingCard.tsx',
  'src/components/auctions/AuctionListingLedger.tsx',
  'src/app/terms/page.tsx',
  'src/app/terms/TermsPrintButton.tsx',
];

const emojiAuditFiles = [
  ...filesToAudit,
  'src/app/developments/page.tsx',
  'src/lib/calculations/developments.ts',
  'src/lib/store/slices/developmentSlice.ts',
  'src/lib/store/utils/taskSync.ts',
  'src/lib/auctions/auctionDirectory.ts',
  'src/lib/auctions/auctionListingMapper.ts',
];

const emojiRegex = /[\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F1E0}-\u{1F1FF}]/u;

console.log('====================================================');
console.log('STATIC ANALYSIS AUDIT: ZERO INLINE MATH & EMOJI SCAN');
console.log('====================================================\n');

let totalMathViolations = 0;
let totalEmojiViolations = 0;

// 1. Zero Inline Financial Math Audit using TypeScript AST
function runMathAstAudit() {
  using api = new API();
  let violationsCount = 0;

  console.log('--- 1. AST AUDIT: ZERO INLINE FINANCIAL MATH IN JSX ---');
  for (const relPath of filesToAudit) {
    const fullPath = path.resolve(process.cwd(), relPath);
    if (!fs.existsSync(fullPath)) {
      console.error(`File NOT found: ${relPath}`);
      return { missingFile: true, violationsCount };
    }
    const code = fs.readFileSync(fullPath, 'utf8');
    using retained = api.createSourceFile(fullPath, code, {
      scriptKind: ScriptKind.TSX,
    });
    const { sourceFile } = retained;

    const fileViolations = [];

    function checkNode(node, insideJsx) {
      const isJsxExpr = isJsxExpression(node);
      const nowInsideJsx = insideJsx || isJsxExpr;

      if (nowInsideJsx && isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        const isArithmetic =
          op === SyntaxKind.PlusToken ||
          op === SyntaxKind.MinusToken ||
          op === SyntaxKind.AsteriskToken ||
          op === SyntaxKind.SlashToken ||
          op === SyntaxKind.PercentToken;

        if (isArithmetic) {
          // Exclude string concatenation (where left or right is string literal)
          const leftIsString = isStringLiteral(node.left) || isNoSubstitutionTemplateLiteral(node.left);
          const rightIsString = isStringLiteral(node.right) || isNoSubstitutionTemplateLiteral(node.right);
          if (op === SyntaxKind.PlusToken && (leftIsString || rightIsString)) {
            // Allowed string concatenation
          } else {
            const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
            fileViolations.push({
              line: line + 1,
              character: character + 1,
              text: node.getText(sourceFile),
            });
          }
        }
      }

      node.forEachChild((child) => checkNode(child, nowInsideJsx));
    }

    sourceFile.forEachChild((node) => checkNode(node, false));

    if (fileViolations.length === 0) {
      console.log(`PASS: ${relPath} — 0 inline math operators in JSX`);
    } else {
      console.error(`FAIL: ${relPath} — ${fileViolations.length} inline math violation(s):`);
      for (const v of fileViolations) {
        console.error(`   Line ${v.line}:${v.character} -> ${v.text}`);
      }
      violationsCount += fileViolations.length;
    }
  }

  return { missingFile: false, violationsCount };
}

const mathAudit = runMathAstAudit();
if (mathAudit.missingFile) {
  process.exit(1);
}
totalMathViolations = mathAudit.violationsCount;

// 2. WhatsApp & UI Emoji Audit
console.log('\n--- 2. EMOJI AUDIT: ZERO UNICODE EMOJIS OR DINGBATS ---');
for (const relPath of emojiAuditFiles) {
  const fullPath = path.resolve(process.cwd(), relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const lines = code.split('\n');
  const violations = [];

  lines.forEach((lineText, idx) => {
    const match = lineText.match(emojiRegex);
    if (match) {
      violations.push({ line: idx + 1, match: match[0], text: lineText.trim() });
    }
  });

  if (violations.length === 0) {
    console.log(`PASS: ${relPath} — 0 Unicode emojis`);
  } else {
    console.error(`FAIL: ${relPath} — ${violations.length} emoji violation(s):`);
    for (const v of violations) {
      console.error(`   Line ${v.line}: '${v.match}' in: "${v.text}"`);
    }
    totalEmojiViolations += violations.length;
  }
}

console.log('\n====================================================');
console.log(`AUDIT SUMMARY: Math Violations: ${totalMathViolations}, Emoji Violations: ${totalEmojiViolations}`);
console.log('====================================================');

if (totalMathViolations > 0 || totalEmojiViolations > 0) {
  process.exit(1);
} else {
  console.log('AUDIT PASSED WITH 0 VIOLATIONS.');
  process.exit(0);
}
