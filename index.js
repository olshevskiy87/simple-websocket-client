const MAX_LINES_COUNT = 1000;
const STG_URL_HIST_KEY = 'ext_swc_url_history';
const STG_URL_FAV_KEY = 'ext_swc_favorites';
const STG_REQUEST_KEY = 'ext_swc_request';
const STG_MSG_TS_MS_KEY = 'ext_swc_msg_ts_ms';
const STG_MSGS_NUM_KEY = 'ext_swc_msgs_num';

const JSONColorScheme = {
    keyColor: 'black',
    numberColor: 'blue',
    stringColor: 'green',
    trueColor: 'firebrick',
    falseColor: 'firebrick',
    nullColor: 'gray',
};

const STATUS_COLORS = { CLOSED: '#000', 'OPENING ...': '#999900', OPENED: '#009900' };

const byId = (id) => document.getElementById(id);

const URL_FIELDS = {
    schema: [byId('serverSchema'), 'ext_swc_schema'],
    host: [byId('serverHost'), 'ext_swc_host'],
    port: [byId('serverPort'), 'ext_swc_port'],
    path: [byId('serverPath'), 'ext_swc_path'],
    params: [byId('serverParams'), 'ext_swc_params'],
    binaryType: [byId('binaryType'), 'ext_swc_bintype'],
};

const urlHistory = byId('urlHistory');
const favorites = byId('favorites');
const binaryType = byId('binaryType');
const connectionStatus = byId('connectionStatus');
const connectButton = byId('connectButton');
const disconnectButton = byId('disconnectButton');
const sendMessage = byId('sendMessage');
const sendButton = byId('sendButton');
const sendButtonHelp = byId('sendButtonHelp');
const lastMsgsNum = byId('lastMsgsNum');
const showMsgTsMilliseconds = byId('showMsgTsMilliseconds');
const filterMessage = byId('filterMessage');
const messages = byId('messages');
const viewMessage = byId('viewMessage');
const viewMessageChk = byId('viewMessageChk');

let ws = null;
let lastMsgsNumCur = MAX_LINES_COUNT;

const getUrl = () => {
    const { schema, host, port, path, params } = Object.fromEntries(
        Object.entries(URL_FIELDS).map(([name, [el]]) => [name, el.value]),
    );
    return `${schema}://${host}${port ? `:${port}` : ''}${path ? `/${path}` : ''}${params ? `?${params}` : ''}`;
};

const getNowDateStr = () => {
    const now = new Date();
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const ms = showMsgTsMilliseconds.checked ? `.${pad(now.getMilliseconds(), 3)}` : '';
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
        + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}${ms}`;
};

const load = (key) => {
    try {
        return JSON.parse(localStorage.getItem(key)) || {};
    } catch (e) {
        console.error(`could not parse json from storage: ${e.message}`);
        return {};
    }
};

const save = (key, data) => localStorage.setItem(key, JSON.stringify(data));

const addUrlToStorage = (key) => {
    const data = load(key);
    data[getUrl()] = Object.fromEntries(
        Object.entries(URL_FIELDS).map(([name, [el]]) => [name, el.value]),
    );
    save(key, data);
};

const updateSelect = (select, key) => {
    select.replaceChildren(...Object.keys(load(key)).map((url) => new Option(url, url)));
};

const setState = (state) => {
    const closed = state === 'CLOSED';
    const opened = state === 'OPENED';
    connectionStatus.textContent = state;
    connectionStatus.style.color = STATUS_COLORS[state];
    [...Object.values(URL_FIELDS).map(([el]) => el), lastMsgsNum]
        .forEach((el) => { el.disabled = !closed; });
    connectButton.classList.toggle('hidden', !closed);
    disconnectButton.classList.toggle('hidden', closed);
    sendButton.disabled = !opened;
    sendButtonHelp.classList.toggle('disabledText', !opened);
};

const toggleViewMessagePanel = (show) => {
    messages.style.width = show ? 'calc(70vw - 54px)' : 'calc(100vw - 54px)';
    viewMessage.classList.toggle('hidden', !show);
    viewMessageChk.checked = show;
};

const messageClickHandler = (event) => {
    if (!event.ctrlKey && !event.metaKey) {
        return;
    }
    const msg = event.currentTarget;
    let data;
    try {
        data = JSON.parse(msg.rawData);
    } catch (e) {
        console.error(`could not parse json: ${e.message}`);
        return;
    }
    const colorizedJSON = jsonFormatHighlight(data, JSONColorScheme);
    if (event.altKey) {
        toggleViewMessagePanel(false);
        const msgWindow = window.open('', '_blank');
        if (msgWindow) {
            msgWindow.document.write(`<html><head><link rel="stylesheet" type="text/css" href="css/style.css"/></head><body class="viewMessageBody">${colorizedJSON}</body></html>`);
            msgWindow.document.close();
        } else {
            alert('Please, allow pop-up windows for this site');
        }
    } else {
        toggleViewMessagePanel(true);
        viewMessage.innerHTML = colorizedJSON;
    }
    messages.querySelectorAll('pre').forEach((el) => { el.style.backgroundColor = '#fff'; });
    msg.style.backgroundColor = '#eee';
};

const applyFilter = (msg) => {
    msg.hidden = !msg.textContent.includes(filterMessage.value);
};

const addMessage = (data, type) => {
    const msg = document.createElement('pre');
    msg.textContent = `[${getNowDateStr()}] ${data}`;
    msg.rawData = data;
    msg.addEventListener('click', messageClickHandler);
    if (type === 'SENT') {
        msg.classList.add('sent');
    }
    applyFilter(msg);
    messages.append(msg);
    while (messages.childElementCount > lastMsgsNumCur) {
        messages.firstElementChild.remove();
    }
    messages.scrollTop = messages.scrollHeight;
};

const onMessage = ({ data }) => {
    if (!(data instanceof ArrayBuffer)) {
        addMessage(data);
        return;
    }
    const text = new TextDecoder().decode(data);
    addMessage(binaryType.value === 'arraybuffer' ? text.slice(1) : text);
};

const close = () => {
    const socket = ws;
    ws = null;
    if (socket) {
        socket.close();
    }
    setState('CLOSED');
};

const open = () => {
    close();

    const num = parseInt(lastMsgsNum.value, 10);
    lastMsgsNumCur = num > 0 ? num : MAX_LINES_COUNT;
    if (num > 0) {
        lastMsgsNum.value = num;
    }

    let socket;
    try {
        socket = new WebSocket(getUrl());
    } catch (e) {
        alert(e.message);
        return;
    }
    ws = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => { if (ws === socket) setState('OPENED'); };
    socket.onmessage = (e) => { if (ws === socket) onMessage(e); };
    socket.onclose = () => { if (ws === socket) close(); };

    setState('OPENING ...');

    Object.values(URL_FIELDS).forEach(([el, key]) => localStorage.setItem(key, el.value));
    localStorage.setItem(STG_MSGS_NUM_KEY, lastMsgsNum.value);
    addUrlToStorage(STG_URL_HIST_KEY);
    updateSelect(urlHistory, STG_URL_HIST_KEY);
};

const applyFromSelect = (select, key) => {
    const data = load(key)[select.value];
    if (!data) {
        console.warn('could not retrieve saved url');
        return;
    }
    Object.entries(URL_FIELDS).forEach(([name, [el]]) => {
        if (data[name] !== undefined) {
            el.value = data[name];
        }
    });
    close();
};

const deleteFromSelect = (select, key) => {
    const data = load(key);
    delete data[select.value];
    save(key, data);
    updateSelect(select, key);
};

const parseURL = () => {
    const raw = window.prompt('enter ws connection URL');
    if (!raw) {
        return;
    }
    let url;
    try {
        url = new URL(raw);
    } catch (e) {
        alert(`could not parse URL: ${e.message}`);
        return;
    }
    const values = {
        schema: url.protocol.replace(':', ''),
        host: url.hostname,
        port: url.port,
        path: url.pathname.replace(/^\/+/, ''),
        params: url.search.replace(/^\?+/, ''),
    };
    Object.entries(values).forEach(([name, value]) => { URL_FIELDS[name][0].value = value; });
};

const send = () => {
    if (ws?.readyState !== WebSocket.OPEN) {
        return;
    }
    const msg = sendMessage.value;
    addMessage(msg, 'SENT');
    ws.send(msg);
    localStorage.setItem(STG_REQUEST_KEY, msg);
};

const on = (id, event, handler) => byId(id).addEventListener(event, handler);

const restore = () => {
    const fields = [
        ...Object.values(URL_FIELDS),
        [sendMessage, STG_REQUEST_KEY],
        [lastMsgsNum, STG_MSGS_NUM_KEY],
    ];
    fields.forEach(([el, key]) => {
        const value = localStorage.getItem(key);
        if (value !== null) {
            el.value = value;
        }
    });
    showMsgTsMilliseconds.checked = localStorage.getItem(STG_MSG_TS_MS_KEY) === 'true';
};

updateSelect(urlHistory, STG_URL_HIST_KEY);
updateSelect(favorites, STG_URL_FAV_KEY);
favorites.selectedIndex = -1;
restore();

on('urlHistory', 'change', () => applyFromSelect(urlHistory, STG_URL_HIST_KEY));
on('favorites', 'change', () => applyFromSelect(favorites, STG_URL_FAV_KEY));
on('favApplyButton', 'click', () => applyFromSelect(favorites, STG_URL_FAV_KEY));
on('favDelButton', 'click', () => deleteFromSelect(favorites, STG_URL_FAV_KEY));
on('favAddButton', 'click', () => {
    addUrlToStorage(STG_URL_FAV_KEY);
    updateSelect(favorites, STG_URL_FAV_KEY);
});
on('historyDelButton', 'click', () => deleteFromSelect(urlHistory, STG_URL_HIST_KEY));
on('historyDelAllButton', 'click', () => {
    if (confirm('Are you sure you want to clear URL history?')) {
        save(STG_URL_HIST_KEY, {});
        updateSelect(urlHistory, STG_URL_HIST_KEY);
    }
});
['serverSchema', 'serverHost', 'serverPort', 'serverPath', 'serverParams'].forEach((id) => {
    on(id, 'keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            connectButton.click();
        }
    });
});
on('parseURLButton', 'click', parseURL);
on('connectButton', 'click', open);
on('disconnectButton', 'click', close);
on('sendButton', 'click', send);
on('sendMessage', 'keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        send();
    }
});
on('sendMessage', 'change', () => localStorage.setItem(STG_REQUEST_KEY, sendMessage.value));
on('clearMessage', 'click', () => {
    messages.replaceChildren();
    viewMessage.replaceChildren();
    toggleViewMessagePanel(false);
});
on('filterMessage', 'input', () => messages.querySelectorAll('pre').forEach(applyFilter));
on('showMsgTsMilliseconds', 'change', () => {
    localStorage.setItem(STG_MSG_TS_MS_KEY, showMsgTsMilliseconds.checked);
});
on('viewMessageChk', 'change', () => toggleViewMessagePanel(viewMessageChk.checked));
