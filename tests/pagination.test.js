const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');

const paginationTemplate = path.join(__dirname, '..', 'views', 'partials', 'pagination.ejs');

async function renderPagination(page, totalPages, extraLocals = {}) {
  return ejs.renderFile(paginationTemplate, { page, totalPages, ...extraLocals });
}

function renderedPageNumbers(html) {
  return [...html.matchAll(/<(?:a|span)[^>]*>(\d+)<\/(?:a|span)>/g)].map(match => Number(match[1]));
}

test('pagination keeps every page visible up to five pages and always renders both arrows', async () => {
  const html = await renderPagination(3, 5);

  assert.deepEqual(renderedPageNumbers(html), [1, 2, 3, 4, 5]);
  assert.match(html, /rel="prev"/);
  assert.match(html, /rel="next"/);
  assert.doesNotMatch(html, /pagination-ellipsis/);
});

test('pagination compacts the beginning of a long list like 1 2 3 … 9 10 11', async () => {
  const html = await renderPagination(1, 11);

  assert.deepEqual(renderedPageNumbers(html), [1, 2, 3, 9, 10, 11]);
  assert.equal((html.match(/pagination-ellipsis/g) || []).length, 1);
  assert.match(html, /page-arrow page-disabled/);
  assert.match(html, /href="\?page=2" rel="next"/);
});

test('pagination follows the current page in the middle and preserves query parameters', async () => {
  const html = await renderPagination(6, 11, { paginationQuery: 'q=test&scope=title' });

  assert.deepEqual(renderedPageNumbers(html), [1, 5, 6, 7, 11]);
  assert.equal((html.match(/pagination-ellipsis/g) || []).length, 2);
  assert.match(html, /href="\?q=test&amp;scope=title&amp;page=5" rel="prev"/);
  assert.match(html, /href="\?q=test&amp;scope=title&amp;page=7" rel="next"/);
});

test('pagination disables only the next arrow on the last page', async () => {
  const html = await renderPagination(11, 11);

  assert.deepEqual(renderedPageNumbers(html), [1, 2, 3, 9, 10, 11]);
  assert.match(html, /href="\?page=10" rel="prev"/);
  assert.match(html, /aria-label="Aucune page suivante"/);
});
