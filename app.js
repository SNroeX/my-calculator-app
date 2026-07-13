/**
 * JavaScript Fallback Parser (mirrors engine.cpp exactly)
 * Used if WebAssembly is not loaded or failing.
 */
class JSCalculatorFallback {
    constructor() {
        this.memory = 0.0;
        this.history = [];
    }

    evaluate(expression) {
        try {
            let pos = 0;
            const str = expression;
            
            const peek = () => pos < str.length ? str[pos] : '\0';
            const get = () => pos < str.length ? str[pos++] : '\0';
            const skipWhitespace = () => {
                while (pos < str.length && /\s/.test(str[pos])) {
                    pos++;
                }
            };

            const parsePrimary = () => {
                skipWhitespace();
                let c = peek();

                if (c === '+') {
                    get();
                    return parsePrimary();
                }
                if (c === '-') {
                    get();
                    return -parsePrimary();
                }

                if (c === '(') {
                    get();
                    let val = parseExpression();
                    skipWhitespace();
                    if (get() !== ')') {
                        throw new Error("Missing closing parenthesis");
                    }
                    return val;
                }

                if (/[a-zA-Z]/.test(c)) {
                    let name = "";
                    while (/[a-zA-Z]/.test(peek())) {
                        name += get();
                    }
                    skipWhitespace();

                    if (name.toLowerCase() === "pi") {
                        return Math.PI;
                    }
                    if (name.toLowerCase() === "e") {
                        return Math.E;
                    }

                    if (peek() !== '(') {
                        throw new Error(`Expected '(' after function '${name}'`);
                    }
                    get(); // '('
                    let arg = parseExpression();
                    skipWhitespace();
                    if (get() !== ')') {
                        throw new Error(`Missing closing parenthesis for function '${name}'`);
                    }

                    name = name.toLowerCase();
                    if (name === "sin") return Math.sin(arg);
                    if (name === "cos") return Math.cos(arg);
                    if (name === "tan") return Math.tan(arg);
                    if (name === "sqrt") {
                        if (arg < 0) throw new Error("Square root of negative number");
                        return Math.sqrt(arg);
                    }
                    if (name === "log") {
                        if (arg <= 0) throw new Error("Log of non-positive number");
                        return Math.log10(arg);
                    }
                    if (name === "ln") {
                        if (arg <= 0) throw new Error("Log of non-positive number");
                        return Math.log(arg);
                    }
                    if (name === "abs") return Math.abs(arg);

                    throw new Error(`Unknown function or constant '${name}'`);
                }

                if (/\d/.test(c) || c === '.') {
                    let numStr = "";
                    let hasDot = false;
                    while (/\d/.test(peek()) || peek() === '.') {
                        let nextC = peek();
                        if (nextC === '.') {
                            if (hasDot) throw new Error("Multiple decimal points");
                            hasDot = true;
                        }
                        numStr += get();
                    }
                    return parseFloat(numStr);
                }

                throw new Error(`Invalid character '${c}'`);
            };

            const parseFactor = () => {
                let val = parsePrimary();
                skipWhitespace();
                if (peek() === '^') {
                    get();
                    let exponent = parseFactor();
                    val = Math.pow(val, exponent);
                }
                return val;
            };

            const parseTerm = () => {
                let val = parseFactor();
                while (true) {
                    skipWhitespace();
                    let op = peek();
                    if (op === '*' || op === '/') {
                        get();
                        let nextVal = parseFactor();
                        if (op === '*') {
                            val *= nextVal;
                        } else {
                            if (nextVal === 0) throw new Error("Division by zero");
                            val /= nextVal;
                        }
                    } else {
                        break;
                    }
                }
                return val;
            };

            const parseExpression = () => {
                let val = parseTerm();
                while (true) {
                    skipWhitespace();
                    let op = peek();
                    if (op === '+' || op === '-') {
                        get();
                        let nextVal = parseTerm();
                        if (op === '+') val += nextVal;
                        else val -= nextVal;
                    } else {
                        break;
                    }
                }
                return val;
            };

            skipWhitespace();
            if (peek() === '\0') {
                return "0";
            }
            let result = parseExpression();
            skipWhitespace();
            if (peek() !== '\0') {
                throw new Error(`Unexpected character '${peek()}'`);
            }

            // Limit floating point precision issues and convert to string
            let resultStr = Number(result.toPrecision(12)).toString();

            this.history.push(`${expression} = ${resultStr}`);
            if (this.history.length > 50) {
                this.history.shift();
            }

            return resultStr;
        } catch (e) {
            return "Error: " + e.message;
        }
    }

    clearHistory() {
        this.history = [];
    }

    getHistory() {
        return this.history.slice().reverse().join(";");
    }

    getMemory() {
        return this.memory;
    }

    setMemory(val) {
        this.memory = val;
    }

    addToMemory(val) {
        this.memory += val;
    }

    subtractFromMemory(val) {
        this.memory -= val;
    }

    clearMemory() {
        this.memory = 0.0;
    }
}

// Global state variables
let calc = null;
let engineActive = 'none'; // 'wasm' or 'js' or 'none'
let currentInputExpression = "";
let lastResultEvaluated = false;

// DOM Elements
const displayExpr = document.getElementById("display-expr");
const displayResult = document.getElementById("display-result");
const engineStatusDot = document.getElementById("engine-status-dot");
const engineStatusText = document.getElementById("engine-status-text");
const scientificPanel = document.getElementById("scientific-panel");
const toggleSciBtn = document.getElementById("toggle-sci-btn");
const historyDrawer = document.getElementById("history-drawer");
const toggleHistoryBtn = document.getElementById("toggle-history-btn");
const closeHistoryBtn = document.getElementById("close-history-btn");
const historyList = document.getElementById("history-list");
const clearHistoryBtn = document.getElementById("clear-history-btn");
const memoryIndicator = document.getElementById("memory-indicator");
const memoryValText = document.getElementById("memory-val");
const btnAc = document.getElementById("btn-ac");

// Function to try loading Emscripten WASM module
function initEngine() {
    // If Module exists and has Calculator runtime
    if (typeof Module !== 'undefined' && Module.Calculator) {
        try {
            calc = new Module.Calculator();
            engineActive = 'wasm';
            engineStatusDot.className = "badge-dot active-wasm";
            engineStatusText.textContent = "Engine: C++ WebAssembly";
            console.log("C++ WebAssembly calculation engine loaded successfully.");
            updateMemoryDisplay();
            updateHistoryList();
            return;
        } catch (e) {
            console.warn("Emscripten Module was found but initialization failed: ", e);
        }
    }

    // Fall back to JS Engine
    calc = new JSCalculatorFallback();
    engineActive = 'js';
    engineStatusDot.className = "badge-dot active-js";
    engineStatusText.textContent = "Engine: JS Fallback";
    console.log("JS calculator engine fallback active (local mode).");
    updateMemoryDisplay();
    updateHistoryList();
}

// Load WASM dynamically
// We dynamically create script tag for wasm/calculator.js
const wasmScript = document.createElement("script");
wasmScript.src = "wasm/calculator.js";
wasmScript.onload = () => {
    // Emscripten exposes Module. If it's a modular build or has runtimeInitialized hook
    if (typeof Module !== 'undefined') {
        if (Module.runtimeInitialized) {
            initEngine();
        } else {
            Module.onRuntimeInitialized = () => {
                initEngine();
            };
        }
    } else {
        initEngine();
    }
};
wasmScript.onerror = () => {
    console.log("Wasm script could not load (possibly not compiled yet). Activating fallback.");
    initEngine();
};
document.head.appendChild(wasmScript);

// Safe timeout backup: if Wasm script finishes loading but does not initialize within 1.5s
setTimeout(() => {
    if (engineActive === 'none') {
        console.log("WebAssembly load timeout. Falling back to JavaScript engine.");
        initEngine();
    }
}, 1500);


/* --- UI DISPLAY & RENDERING --- */

function formatDisplayExpression(expr) {
    if (!expr) return "";
    return expr
        .replace(/\*/g, " × ")
        .replace(/\//g, " ÷ ")
        .replace(/\+/g, " + ")
        .replace(/\-/g, " − ")
        .replace(/\^/g, " ^ ")
        .replace(/pi/gi, "π")
        .replace(/e/g, "e");
}

function updateScreen() {
    displayExpr.textContent = formatDisplayExpression(currentInputExpression);
    
    // Add micro-animation class
    displayExpr.classList.add("screen-update");
    displayResult.classList.add("screen-update");
    setTimeout(() => {
        displayExpr.classList.remove("screen-update");
        displayResult.classList.remove("screen-update");
    }, 150);

    // Adjust font size dynamically if text is too long
    const resLen = displayResult.textContent.length;
    if (resLen > 16) {
        displayResult.style.fontSize = "1.6rem";
    } else if (resLen > 10) {
        displayResult.style.fontSize = "2.2rem";
    } else {
        displayResult.style.fontSize = "2.8rem";
    }

    // Toggle AC / C text depending on state
    if (currentInputExpression === "") {
        btnAc.textContent = "AC";
    } else {
        btnAc.textContent = "C";
    }
}

function updateMemoryDisplay() {
    if (!calc) return;
    const memVal = calc.getMemory();
    if (memVal !== 0.0) {
        memoryValText.textContent = Number(memVal.toPrecision(12)).toString();
        memoryIndicator.style.opacity = "1";
    } else {
        memoryIndicator.style.opacity = "0";
    }
}

function updateHistoryList() {
    if (!calc) return;
    const rawHistory = calc.getHistory();
    historyList.innerHTML = "";
    
    if (!rawHistory) {
        historyList.innerHTML = `<li class="history-empty">No history yet</li>`;
        return;
    }

    const items = rawHistory.split(";");
    items.forEach(item => {
        const parts = item.split("=");
        if (parts.length === 2) {
            const expr = parts[0].trim();
            const res = parts[1].trim();
            
            const li = document.createElement("li");
            li.className = "history-entry";
            li.innerHTML = `
                <span class="history-expr">${formatDisplayExpression(expr)}</span>
                <span class="history-res">${res}</span>
            `;
            
            // Clicking history loads the expression or result
            li.addEventListener("click", () => {
                currentInputExpression = expr;
                displayResult.textContent = res;
                lastResultEvaluated = true;
                updateScreen();
                // Close drawer on mobile automatically
                if (window.innerWidth < 440) {
                    historyDrawer.classList.add("hidden");
                    toggleHistoryBtn.classList.remove("active");
                }
            });
            historyList.appendChild(li);
        }
    });
}

/* --- CALCULATOR OPERATIONS --- */

function inputCharacter(char) {
    if (lastResultEvaluated) {
        // If typing directly after equals, reset expression unless operator is typed
        if (["+", "-", "*", "/", "^"].includes(char)) {
            currentInputExpression = displayResult.textContent;
        } else {
            currentInputExpression = "";
        }
        lastResultEvaluated = false;
    }
    currentInputExpression += char;
    updateScreen();
}

function inputFunction(func) {
    if (lastResultEvaluated) {
        currentInputExpression = "";
        lastResultEvaluated = false;
    }
    currentInputExpression += func;
    updateScreen();
}

function handleBackspace() {
    if (lastResultEvaluated) {
        currentInputExpression = "";
        lastResultEvaluated = false;
        displayResult.textContent = "0";
        updateScreen();
        return;
    }

    // Smart backspace: if expression ends with standard function names, delete the whole function word
    const funcEndings = ["sin(", "cos(", "tan(", "sqrt(", "log(", "abs("];
    let matchedFunc = false;
    for (const f of funcEndings) {
        if (currentInputExpression.endsWith(f)) {
            currentInputExpression = currentInputExpression.substring(0, currentInputExpression.length - f.length);
            matchedFunc = true;
            break;
        }
    }
    
    // Check for "ln("
    if (!matchedFunc && currentInputExpression.endsWith("ln(")) {
        currentInputExpression = currentInputExpression.substring(0, currentInputExpression.length - 3);
        matchedFunc = true;
    }

    if (!matchedFunc && currentInputExpression.length > 0) {
        currentInputExpression = currentInputExpression.slice(0, -1);
    }
    
    updateScreen();
}

function handleClear() {
    currentInputExpression = "";
    displayResult.textContent = "0";
    lastResultEvaluated = false;
    updateScreen();
}

function handleEvaluate() {
    if (!calc || currentInputExpression.trim() === "") return;
    
    const expressionToEvaluate = currentInputExpression;
    const result = calc.evaluate(expressionToEvaluate);
    
    displayResult.textContent = result;
    lastResultEvaluated = true;
    
    updateMemoryDisplay();
    updateHistoryList();
    updateScreen();
}

/* --- MEMORY OPERATIONS --- */

function handleMemory(action) {
    if (!calc) return;
    
    // Evaluate current expression first if we're adding/subtracting
    let currentValue = parseFloat(displayResult.textContent);
    if (isNaN(currentValue) || displayResult.textContent.startsWith("Error")) {
        currentValue = 0.0;
    }

    switch (action) {
        case 'mc':
            calc.clearMemory();
            break;
        case 'mr':
            inputCharacter(calc.getMemory().toString());
            break;
        case 'm-plus':
            // Evaluate current state first
            if (currentInputExpression !== "" && !lastResultEvaluated) {
                handleEvaluate();
                currentValue = parseFloat(displayResult.textContent);
            }
            if (!isNaN(currentValue)) {
                calc.addToMemory(currentValue);
            }
            lastResultEvaluated = true;
            break;
        case 'm-minus':
            // Evaluate current state first
            if (currentInputExpression !== "" && !lastResultEvaluated) {
                handleEvaluate();
                currentValue = parseFloat(displayResult.textContent);
            }
            if (!isNaN(currentValue)) {
                calc.subtractFromMemory(currentValue);
            }
            lastResultEvaluated = true;
            break;
    }
    
    updateMemoryDisplay();
}

/* --- EVENT LISTENERS --- */

// Keyboard grid click events
document.querySelectorAll(".btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const action = btn.getAttribute("data-action");
        const val = btn.getAttribute("data-val");

        switch (action) {
            case 'char':
                inputCharacter(val);
                break;
            case 'func':
                inputFunction(val);
                break;
            case 'abs':
                inputFunction(val);
                break;
            case 'backspace':
                handleBackspace();
                break;
            case 'ac':
                handleClear();
                break;
            case 'equals':
                handleEvaluate();
                break;
            case 'mc':
            case 'mr':
            case 'm-plus':
            case 'm-minus':
                handleMemory(action);
                break;
        }
    });
});

// Header UI Drawer Toggles
toggleSciBtn.addEventListener("click", () => {
    scientificPanel.classList.toggle("collapsed");
    toggleSciBtn.classList.toggle("active");
});

toggleHistoryBtn.addEventListener("click", () => {
    historyDrawer.classList.toggle("hidden");
    toggleHistoryBtn.classList.toggle("active");
});

closeHistoryBtn.addEventListener("click", () => {
    historyDrawer.classList.add("hidden");
    toggleHistoryBtn.classList.remove("active");
});

clearHistoryBtn.addEventListener("click", () => {
    if (calc) {
        calc.clearHistory();
        updateHistoryList();
    }
});

/* --- PHYSICAL KEYBOARD SYSTEM --- */

const keyMapping = {
    '0': { selector: 'button[data-val="0"]', action: () => inputCharacter('0') },
    '1': { selector: 'button[data-val="1"]', action: () => inputCharacter('1') },
    '2': { selector: 'button[data-val="2"]', action: () => inputCharacter('2') },
    '3': { selector: 'button[data-val="3"]', action: () => inputCharacter('3') },
    '4': { selector: 'button[data-val="4"]', action: () => inputCharacter('4') },
    '5': { selector: 'button[data-val="5"]', action: () => inputCharacter('5') },
    '6': { selector: 'button[data-val="6"]', action: () => inputCharacter('6') },
    '7': { selector: 'button[data-val="7"]', action: () => inputCharacter('7') },
    '8': { selector: 'button[data-val="8"]', action: () => inputCharacter('8') },
    '9': { selector: 'button[data-val="9"]', action: () => inputCharacter('9') },
    '.': { selector: 'button[data-val="."]', action: () => inputCharacter('.') },
    '+': { selector: 'button[data-val="+"]', action: () => inputCharacter('+') },
    '-': { selector: 'button[data-val="-"]', action: () => inputCharacter('-') },
    '*': { selector: 'button[data-val="*"]', action: () => inputCharacter('*') },
    'x': { selector: 'button[data-val="*"]', action: () => inputCharacter('*') },
    'X': { selector: 'button[data-val="*"]', action: () => inputCharacter('*') },
    '/': { selector: 'button[data-val="/"]', action: () => inputCharacter('/') },
    '^': { selector: 'button[data-val="^"]', action: () => inputCharacter('^') },
    '(': { selector: 'button[data-val="("]', action: () => inputCharacter('(') },
    ')': { selector: 'button[data-val=")"]', action: () => inputCharacter(')') },
    'Enter': { selector: '#btn-equals', action: handleEvaluate },
    '=': { selector: '#btn-equals', action: handleEvaluate },
    'Backspace': { selector: 'button[data-action="backspace"]', action: handleBackspace },
    'Escape': { selector: '#btn-ac', action: handleClear },
    'Delete': { selector: '#btn-ac', action: handleClear }
};

window.addEventListener("keydown", (e) => {
    // Prevent default browser shortcuts like backspace navigating away
    if (keyMapping[e.key]) {
        e.preventDefault();
        const mapping = keyMapping[e.key];
        
        // Execute logic
        mapping.action();
        
        // Find element to add visual active state
        const element = document.querySelector(mapping.selector);
        if (element) {
            element.classList.add("keyboard-active");
            setTimeout(() => {
                element.classList.remove("keyboard-active");
            }, 100);
        }
    }
});
