const BRANCHES = {
    life: {
        color: {light: '#006699', dark: '#10b981'},
        mainBranch: true,
        branchOrder: 1,
        showFutureDot: true
    },
    academic: {
        color: {light: '#66a3c2', dark: '#34d399'},
        branchOrder: 3,
        showFutureDot: true
    },
    work: {
        color: {light: '#3385ad', dark: '#059669'},
        branchOrder: 4,
        showFutureDot: true
    },
    work2: {
        color: {light: '#3993c1', dark: '#07b67f'},
        branchOrder: 2,
        showFutureDot: false
    },
};

const FALLBACK_COLOR = {light: '#999', dark: '#d0d0d0'};

const MAIN_BRANCH = Object.keys(BRANCHES).find(name => BRANCHES[name].mainBranch);

const BRANCH_LANES = new Map(Object.keys(BRANCHES)
    .sort((a, b) => BRANCHES[a].branchOrder - BRANCHES[b].branchOrder)
    .map((name, lane) => [name, lane]));

const EXPAND_BUTTON_ID = 'git-graph-expand-btn';
const MOBILE_BREAKPOINT = 720;
const GRAPH_LEFT_PADDING = 2;
const MESSAGE_GAP = 20;
const MIN_GRAPH_HEIGHT = 240;
const BUTTON_HEIGHT_SPACE = 60;
// half of --commit-dot-size in styles.css
const DOT_RADIUS = 7;
// length of a dotted line leading to hidden history or the future, relative to the commit spacing
const STUB_LENGTH_RATIO = 0.7;
const MAX_KINK_RATIO = 0.2;

let isGraphExpanded = false;

const isDarkTheme = () => {
    const theme = document.documentElement.getAttribute('data-theme');
    if (theme === 'dark' || theme === 'light') return theme === 'dark';

    return window.matchMedia?.('(prefers-color-scheme: dark)').matches;
};

/** Everything that depends on the current viewport and theme, read once per render. */
const readRenderSettings = () => {
    const isMobile = window.innerWidth <= MOBILE_BREAKPOINT;
    const theme = isDarkTheme() ? 'dark' : 'light';
    const fallbackColor = FALLBACK_COLOR[theme];

    return Object.freeze({
        commitSpacing: isMobile ? 80 : 70,
        laneGap: isMobile ? 30 : 50,
        fallbackColor,
        branchColor: branch => BRANCHES[branch]?.color[theme] ?? fallbackColor,
    });
};

const parseParents = rawParents => (rawParents || '')
    .split(',')
    .map(parent => parent.trim())
    .filter(Boolean);

const toCommit = element => ({
    element,
    id: element.dataset.id,
    branch: element.dataset.branch || 'main',
    parents: parseParents(element.dataset.parents),
    order: Number(element.style.getPropertyValue('--order')),
});

const isHidden = element => !isGraphExpanded && element.dataset.defaultCollapsed === 'true';

const applyCommitVisibility = elements => elements
    .forEach(element => element.style.display = isHidden(element) ? 'none' : '');

const positionCommits = (commits, settings) => new Map(commits.map((commit, index) => {
    const lane = BRANCH_LANES.get(commit.branch) ?? 0;
    const rowFromTop = commits.length - 1 - index;

    return [commit.id, {
        x: GRAPH_LEFT_PADDING + lane * settings.laneGap,
        y: settings.commitSpacing / 2 + rowFromTop * settings.commitSpacing,
    }];
}));

const straightPath = (from, to) => `M ${from.x} ${from.y} L ${to.x} ${to.y}`;

const kinkedPath = (from, to, maxKink) => {
    const kinkOffset = Math.min(Math.abs(to.y - from.y) * MAX_KINK_RATIO, maxKink);
    const kinkX = (from.x + to.x) / 2 + kinkOffset;
    const kinkY = (from.y + to.y) / 2;

    return `M ${from.x} ${from.y} L ${kinkX} ${kinkY} L ${to.x} ${to.y}`;
};

const createPath = attributes => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    Object.entries(attributes).forEach(([name, value]) => path.setAttribute(name, value));
    return path;
};

const createLine = (d, color, opacity) => createPath({
    d,
    stroke: color,
    'stroke-width': '3',
    fill: 'none',
    'stroke-linecap': 'round',
    opacity,
});

/** A link takes the colour of the side branch it belongs to, if there is one. */
const linkColor = (child, parent, settings) => {
    const sideBranch = [parent.branch, child.branch].find(branch => branch !== MAIN_BRANCH);
    return settings.branchColor(sideBranch ?? MAIN_BRANCH);
};

const createParentLink = (child, childPosition, parent, parentPosition, settings) => {
    const d = child.branch === parent.branch
        ? straightPath(childPosition, parentPosition)
        : kinkedPath(childPosition, parentPosition, settings.laneGap);

    return createLine(d, linkColor(child, parent, settings), '0.95');
};

/** A short dotted line leaving a commit; direction is -1 for up (future) and 1 for down (history). */
const createStub = (position, direction, color, settings) => {
    const end = {x: position.x, y: position.y + direction * settings.commitSpacing * STUB_LENGTH_RATIO};
    const stub = createLine(straightPath(position, end), color, '0.4');
    stub.setAttribute('stroke-dasharray', '4,6');
    return stub;
};

const hasHiddenHistory = (commit, graph) => {
    if (isGraphExpanded) return commit.order === graph.oldestOrder;

    return commit.parents.some(id => !graph.positions.has(id) && graph.allIds.has(id));
};

const isTopOfBranch = (commit, commits) => !commits
    .some(other => other.branch === commit.branch && other.order > commit.order);

const showsFuture = (commit, commits) =>
    isTopOfBranch(commit, commits) && (BRANCHES[commit.branch]?.showFutureDot ?? true);

const createCommitLinks = (commit, graph, settings) => {
    const position = graph.positions.get(commit.id);

    const links = commit.parents
        .filter(id => graph.positions.has(id))
        .map(id => createParentLink(commit, position, graph.commitsById.get(id), graph.positions.get(id), settings));

    if (hasHiddenHistory(commit, graph)) {
        links.push(createStub(position, 1, settings.fallbackColor, settings));
    }
    if (showsFuture(commit, graph.commits)) {
        links.push(createStub(position, -1, settings.branchColor(commit.branch), settings));
    }

    return links;
};

const placeCommitElement = (commit, {x, y}, color) => {
    const dot = commit.element.querySelector('.commit-dot');
    dot.style.background = color;
    dot.style.left = `${x - DOT_RADIUS}px`;
    dot.style.top = `${y - DOT_RADIUS}px`;

    commit.element.querySelector('.commit-message').style.top = `${y - DOT_RADIUS}px`;

    const yearTag = commit.element.querySelector('.commit-meta');
    yearTag.style.background = color;
    yearTag.style.color = color;
};

const readGraph = (elements, settings) => {
    const commits = elements
        .filter(element => !isHidden(element))
        .map(toCommit)
        .sort((a, b) => a.order - b.order);

    return {
        commits,
        commitsById: new Map(commits.map(commit => [commit.id, commit])),
        allIds: new Set(elements.map(element => element.dataset.id)),
        positions: positionCommits(commits, settings),
        oldestOrder: commits[0]?.order,
    };
};

const reserveMessageOffset = settings => {
    const offset = GRAPH_LEFT_PADDING + (BRANCH_LANES.size - 1) * settings.laneGap + MESSAGE_GAP;
    document.documentElement.style.setProperty('--graph-message-offset', `${offset}px`);
};

const resizeCanvas = (container, canvas, commitCount, settings) => {
    const height = Math.max(MIN_GRAPH_HEIGHT, commitCount * settings.commitSpacing + BUTTON_HEIGHT_SPACE);
    container.style.minHeight = `${height}px`;

    canvas.setAttribute('width', container.clientWidth);
    canvas.setAttribute('height', container.clientHeight);
};

const toggleHistory = () => {
    isGraphExpanded = !isGraphExpanded;
    renderGitGraph();
};

const createExpandButton = container => {
    const button = document.createElement('div');
    button.id = EXPAND_BUTTON_ID;
    button.addEventListener('click', toggleHistory);
    return container.appendChild(button);
};

const updateExpandButton = container => {
    const button = document.getElementById(EXPAND_BUTTON_ID) ?? createExpandButton(container);
    button.textContent = isGraphExpanded ? '↑ Collapse History' : '↓ Show Earlier History (2017-2021)';
};

const renderGitGraph = () => {
    const container = document.getElementById('graph-container');
    const canvas = document.getElementById('graph-canvas');
    const elements = Array.from(container.querySelectorAll('.commit'));
    const settings = readRenderSettings();
    const graph = readGraph(elements, settings);

    reserveMessageOffset(settings);
    applyCommitVisibility(elements);
    resizeCanvas(container, canvas, graph.commits.length, settings);

    graph.commits.forEach(commit =>
        placeCommitElement(commit, graph.positions.get(commit.id), settings.branchColor(commit.branch)));
    canvas.replaceChildren(...graph.commits.flatMap(commit => createCommitLinks(commit, graph, settings)));

    updateExpandButton(container);
};

window.addEventListener('resize', renderGitGraph);

window.addEventListener('color-scheme-toggle', event => {
    if (event.detail.key === 'theme') renderGitGraph();
});

window.addEventListener('storage', event => {
    if (event.key !== 'theme') return;

    document.documentElement.setAttribute('data-theme', event.newValue);
    renderGitGraph();
});

document.addEventListener('DOMContentLoaded', renderGitGraph);
