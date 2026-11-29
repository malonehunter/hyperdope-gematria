// ============================ Database ============================

function queryDatabase() {
	var cVal
	if(sVal() == "") return // empty input
	lastQueryPhrase = sVal() // remember what this box is showing, so a later cipher toggle can refresh it

	if (liveDatabaseMode == true) calcLiveDatabase(userDBlive) // calculate gematria for live database for enabled ciphers

	$("#calcMain").addClass("splitInterface") // split screen

	if (document.getElementById("queryArea") == null) { // create div if it doesn't exist
		var o = '<div id="queryArea" tabindex="-1"></div>'
		$(o).appendTo('body');
	}
	// Position modal below the enabled cipher table (the Ordinal/Reduction values box)
	var ciphTable = document.getElementById("enabledCiphTable");
	if (ciphTable && ciphTable.getBoundingClientRect().height > 0) {
		var ciphBottom = ciphTable.getBoundingClientRect().bottom + window.scrollY;
		document.getElementById("queryArea").style.top = (ciphBottom + 4) + "px";
	} else {
		var inputEl = document.getElementById("inputArea");
		if (inputEl) {
			var inputBottom = inputEl.getBoundingClientRect().bottom + window.scrollY;
			document.getElementById("queryArea").style.top = (inputBottom + 4) + "px";
		}
	}
	
	mArr = [] // array with matching phrases from database
	gemArr = [] // gematria of current phrase for enabled ciphers
	gemArrCiph = [] // indices of enabled ciphers

	numericalMode = NumberArray() // boolean

	// Numbers go where numberQueryPlan() puts them: the SELECTED cipher (pressed in the enabled-ciphers table =
	// breakCipher) first, then on in table order, wrapping to the top — "74" matches 74 in the selected cipher;
	// "74 47" = the selected cipher 74 AND the next enabled cipher 47. The live strip previews the same plan.
	var numPlan = numericalMode ? numberQueryPlan(sVal()) : null
	for (i = 0; i < cipherList.length; i++) {
		if (cipherList[i].enabled) {
			if (!numericalMode) {
				val = cipherList[i].calcGematria(sVal())
				// if (val == 0) val = "n/a"
				gemArr.push(val) // value for current phrase in each enabled cipher
			} else { // numerical mode
				gemArr.push(numPlan[i] === null ? '-' : numPlan[i]) // the cipher's number, or '-' when it takes none
			}
			gemArrCiph.push(i) // corresponding cipher index
		}
	}
	// console.log(gemArr)
	// console.log(gemArrCiph)
	if (optFiltCrossCipherMatch) { searchDBcrossCipher() }
	else if (optFiltSameCipherMatch) { searchDBsameCipher() }

	queryResultInitial = [...queryResult] // save initial matches
	
	// console.log(queryResult)
	
	// var longestPhr = 0; var tmp
	// for (i = 0; i < queryResult.length; i++) {
	// 	tmp = queryResult[i][1].length
	// 	if (tmp > longestPhr) longestPhr = tmp
	// }
	// var tWidth = longestPhr*11 + 58*gemArrCiph.length // 2x1px outer borders + phrase cell and amount of ciphers

	var tWidth = 202 + 58*gemArrCiph.length // 2x1px outer borders + phrase cell and amount of ciphers
	$("#queryArea").css("min-width", tWidth) // set initial/minimal width for the table
	$("#queryArea").css("width", tWidth) // set initial/minimal width for the table
	/*var o = 'min-width:'+tWidth+';width:'+tWidth+';'
	$("#queryArea").attr("style", o) // set minimal/initial width for the table*/
	updateDatabaseQueryTable(0, dbPageItems)

	// Progressive loading: surface the spinner ONLY when this query is waiting on "…" cells
	// (a non-lite cipher enabled before the full db finished streaming); hide it otherwise.
	var _ind = document.getElementById("dbLoadIndicator")
	if (_ind) {
		if (!fullDBLoaded && queryHadUnloadedCipher) { _ind.title = "loading all cyphers…"; _ind.style.display = "inline" }
		else { _ind.style.display = "none" }
	}
}

var _refreshingQuery = false // reentrancy guard: updateTables -> refreshOpenQuery -> queryDatabase must not recurse
function refreshOpenQuery() {
	// Called after any cipher-set change (updateTables). If a matches box is open and maximized,
	// re-run the SAME query so a newly enabled cipher adds its column (and re-ranks) with no
	// resubmit — and a newly disabled cipher drops its column. No-op when no box is open.
	if (_refreshingQuery) return
	var qa = document.getElementById("queryArea")
	if (qa === null || $("#queryArea").hasClass("minimizeQuery")) return // only when open + not minimized
	if (lastQueryPhrase === "") return
	var box = document.getElementById("phraseBox")
	var savedInput = box.value          // preserve whatever the user may be typing now
	var savedFilter = searchBarValue    // preserve the find-in-results filter
	_refreshingQuery = true
	try {
		box.value = lastQueryPhrase       // queryDatabase reads sVal(); point it at the open box's phrase
		queryDatabase()                   // rebuilds the table for the current enabled-cipher set
	} finally {
		box.value = savedInput            // restore silently (direct assignment fires no input event)
		_refreshingQuery = false
	}
	if (savedFilter) searchBarDBQuery(savedFilter) // re-apply the filter over the fresh matches
}

function selectedCipherIndex() {
	// Where a number query starts: the selected (pressed) cipher of the enabled-ciphers table, which is the
	// breakdown cipher (breakCipher) — or the first enabled cipher when that one is not enabled.
	var first = -1
	for (var i = 0; i < cipherList.length; i++) {
		if (!cipherList[i].enabled) continue
		if (first === -1) first = i
		if (cipherList[i].cipherName === breakCipher) return i
	}
	return first
}

function numberTokens(str) {
	// The numbers of a number query (every space-separated token a number, read as NumberArray() reads them), or
	// null when the string is not one. The live strip and the query both go through this, so they cannot disagree.
	var t = String(str).trim().split(" ")
	if (t[0] === "") return null
	for (var i = 0; i < t.length; i++) { if (isNaN(t[i])) return null; t[i] = Number(t[i]) }
	return t
}

function isNumberQuery(str) { return numberTokens(str) !== null } // the query's numerical mode

function numberQueryPlan(str) {
	// Where each number of a number query goes — ONE rule for the live strip (its preview) and the query itself:
	// number k goes to the k-th enabled cipher counted from the selected (pressed) one, wrapping to the top of the
	// table; numbers beyond the enabled ciphers are dropped. Returns an array aligned to cipherList: the number, or
	// null for a cipher that takes none (every entry null when str is not a number query).
	var plan = []
	for (var i = 0; i < cipherList.length; i++) plan.push(null)
	var tokens = numberTokens(str)
	var start = selectedCipherIndex()
	if (tokens === null || start < 0) return plan
	var order = [] // the enabled ciphers, the selected one first — a wheel (symbol) cipher takes no number: nothing to match
	for (var j = start; j < cipherList.length; j++) if (cipherList[j].enabled && !cipherList[j].wheelCipher) order.push(j)
	for (var k = 0; k < start; k++) if (cipherList[k].enabled && !cipherList[k].wheelCipher) order.push(k)
	for (var n = 0; n < tokens.length && n < order.length; n++) plan[order[n]] = tokens[n]
	return plan
}

function refreshOpenNumberQuery() {
	// After the selected cipher changes: an OPEN number query follows it (a word query does not depend on it)
	if (isNumberQuery(lastQueryPhrase)) refreshOpenQuery()
}

function putNumberInBox(num) {
	// The value-cell click (the number or its cell): the number becomes the phrase box's number query — matched in
	// the SELECTED cipher; the clicked cipher is NOT selected (owner 2026-11-07) — exactly as if typed, so the strip
	// previews where it goes. With auto-match on the matches open at once through the Query button (the page's own
	// wiring of it, URL sync included); with it off the number waits in the box for Enter / Query.
	num = String(num).trim()
	if (!isNumberQuery(num)) return // a dash or a blank cell carries no number
	var box = document.getElementById("phraseBox")
	box.value = num
	box.dispatchEvent(new Event("input", { bubbles: true })) // the strip + breakdown, as typing shows them
	if (autoMatchEnabled && (userDB.length > 0 || userDBlive.length > 0)) {
		var btn = document.getElementById("queryDBbtn")
		if (btn) btn.click(); else queryDatabase()
	}
}

function clearDatabaseQueryTable() {
	$("#calcMain").removeClass("splitInterface")
	$("#queryArea").remove() // remove element from page
	searchBarValue = '' // clear search bar
	queryResult = [] // clear
	queryResultInitial = [] // clear
}

function searchDBcrossCipher() { // populate "queryResult" array with matching phrases
	var p, m, n
	queryResult = [] // reset matching phrases
	var tmpArr = [] // one phrase with score and gematria
	var tmpVal = 0 // current phrase value
	var gemArrCiphUsed = [...gemArrCiph]
	if (cipherOrder.length > 0 && !liveDatabaseMode) { // pre-computed mode
		gemArrCiphUsed = getPrecomputedCipherPositions()
	} else if (liveDatabaseMode == true) { // live mode: 0,1,2...
		len = gemArrCiph.length
		gemArrCiphUsed = []
		for (n = 0; n < len; n++) {
			gemArrCiphUsed.push(n)
		}
	}
	// take phrase, take cipher, all values match in cipher add score, build string, next phrase, then sort by score
	for (p = 0; p < userDB.length; p++) { // for each phrase in database
		tmpArr = [0, userDB[p][0]] // reset, set score[0], phrase[1]
		for (m = 0; m < gemArrCiphUsed.length; m++) { // for each enabled cipher index
			if (gemArrCiphUsed[m] === -1) { tmpArr.push(null); continue } // cipher not in current db (not yet loaded) — show "—", no score
			tmpVal = Number(userDB[p][gemArrCiphUsed[m]+1]) // value for that phrase (+1 because [0] contains phrase), string to number
			tmpArr.push(tmpVal) // first add values irrelevant of match validity
			for (n = 0; n < gemArr.length; n++) { // for each gematria value (cross cipher)
				if (tmpVal == gemArr[m]) { 
					// tmpArr[0] += gemArr[n] * 10 // add score for a matching value, same cipher
					tmpArr[0] += 10 + 0.00001*tmpVal // add score for a matching value, same cipher
					n = gemArr.length // exit innermost loop (score is added once for same cross cipher values)
				} else if (tmpVal == gemArr[n]) {
					// tmpArr[0] += gemArr[n] // cross cipher
					tmpArr[0] += 1 + 0.00001*tmpVal // cross cipher
					n = gemArr.length // exit innermost loop
				}
			}
		}
		if (tmpArr[0] > 0) queryResult.push(tmpArr) // if total score is more than zero, add phrase to array
	}
	// Sort by score descending, but pin exact phrase match to top
	var searchPhrase = sVal().toLowerCase()
	queryResult.sort(function(a, b) {
		// Exact phrase match always first
		var aExact = a[1].toLowerCase() === searchPhrase ? 1 : 0
		var bExact = b[1].toLowerCase() === searchPhrase ? 1 : 0
		if (aExact !== bExact) return bExact - aExact
		return b[0] - a[0]; // then by score descending
	});
}

function searchDBsameCipher() { // populate "queryResult" array with matching phrases
	var p, m, n
	queryResult = [] // reset matching phrases
	var tmpArr = [] // one phrase with score and gematria
	var tmpVal = 0 // current phrase value
	var gemArrCiphUsed = [...gemArrCiph]
	if (cipherOrder.length > 0 && !liveDatabaseMode) { // pre-computed mode
		gemArrCiphUsed = getPrecomputedCipherPositions()
	} else if (liveDatabaseMode == true) { // live mode: 0,1,2...
		len = gemArrCiph.length
		gemArrCiphUsed = []
		for (n = 0; n < len; n++) {
			gemArrCiphUsed.push(n)
		}
	}
	// take phrase, take cipher, all values match in cipher add score, build string, next phrase, then sort by score
	for (p = 0; p < userDB.length; p++) { // for each phrase in database
		tmpArr = [0, userDB[p][0]] // reset, set score[0], phrase[1]
		for (m = 0; m < gemArrCiphUsed.length; m++) { // for each enabled cipher index
			if (gemArrCiphUsed[m] === -1) { tmpArr.push(null); continue } // cipher not in current db (not yet loaded) — show "—", no score
			tmpVal = Number(userDB[p][gemArrCiphUsed[m]+1]) // value for that phrase (+1 because [0] contains phrase), string to number
			tmpArr.push(tmpVal) // first add values irrelevant of match validity
			if (tmpVal == gemArr[m]) {
				// tmpArr[0] += gemArr[m] // same cipher, add score
				tmpArr[0] += 1 + 0.00001*gemArr[m] // same cipher, add score
			}
		}
		if (tmpArr[0] > 0) queryResult.push(tmpArr) // if total score is more than zero, add phrase to array
	}
	// Sort by score descending, but pin exact phrase match to top
	var searchPhrase = sVal().toLowerCase()
	queryResult.sort(function(a, b) {
		var aExact = a[1].toLowerCase() === searchPhrase ? 1 : 0
		var bExact = b[1].toLowerCase() === searchPhrase ? 1 : 0
		if (aExact !== bExact) return bExact - aExact
		return b[0] - a[0];
	});
}

function searchBarDBQuery(str) { // search bar
	searchBarValue = str // save input
	if (str == "") {
		queryResult = [...queryResultInitial] // restore inital matches
		updateDatabaseQueryTable(0, dbPageItems)
		document.getElementById('querySearchInput').focus()
		return
	}
	var i; var tmpPhr = ''; var tmpPhr2 = '';
	queryResult = [] // clear current matches 
	for (i = 0; i < queryResultInitial.length; i++) {
		tmpPhr = queryResultInitial[i]
		if (encodingMenuOpened) { // encoding mode
			if (encodingMode == 0 && optGemSubstitutionMode) { // syllables, substitution mode
				tmpPhr2 = tmpPhr.replace(/\[.+\]/g, '').trim() // exclude comments when searching (anagram link)
				if (tmpPhr2.match(new RegExp(str)) !== null) {
					queryResult.push(tmpPhr)
				}
			} else if (tmpPhr.match(new RegExp(str)) !== null) {
				queryResult.push(tmpPhr)
			}
		} else { // database match
			if (tmpPhr[1].match(new RegExp(str)) !== null) queryResult.push(tmpPhr)
		}
	}
	updateDatabaseQueryTable(0, dbPageItems)
}

function updateDatabaseQueryTable(stPos = 0, dItems, scrollBarEvent = false) { // starting position, total displayed items
	var ms, x, y, mCross, mSame, curCiph, curCiphCol

	// stPos - starting position
	// dbPageItems - number of phrases in one section
	var nextBlock = stPos+dbPageItems // position for next section
	if (nextBlock > queryResult.length) nextBlock = queryResult.length // out of bounds
	var valPos = 2 // used to retrive gematria from "gemArr" (no recalculation, [0] - score, [1] - phrase)
	var firstPhrase = true // display cipher names before the first phrase
	var tmpComment, commentMatch, dispPhrase // temporary variables to display comments [...]

	$("#queryArea").removeClass("minimizeQuery") // unhide query area
	var curPos = stPos // current position begins with starting index
	var endPos = stPos + dItems // ending position
	if (curPos < 0) curPos = 0 // out of bounds
	
	if (!scrollBarEvent) {
		if (endPos > queryResult.length) endPos = queryResult.length
		sliderMax = Math.floor(queryResult.length/dbPageItems)
		if (queryResult.length % dbPageItems == 0) sliderMax -= 1 // if total is divisible, no pagination for last element
		curSliderPos = Math.round(curPos/dbPageItems)
		ms = '<div id="queryHeaderBar" style="cursor:pointer;">'
		ms += '<div id="queryCloseBtn" data-click="clearDatabaseQueryTable" title="Close">&times;</div>'
		ms += '<div id="queryMinBtn">_</div>'
		ms += '</div>'
		ms += '<input type="range" min="0" max="'+sliderMax+'" value="'+curSliderPos+'" class="qSlider" id="queryScrollbar">' // slider/scrollbar
		ms += '<input id="querySearchInput" type="text" spellcheck="false" autocomplete="off" value="'+escHtml(searchBarValue)+'" placeholder="Find...">' // search bar
		ms += '<table id="QueryTable" class="HistoryTable" data-startpos='+stPos+' data-dispitems='+dItems+'>'
		ms += '<tbody>'
	} else { // scrollbar used
		if (endPos > queryResult.length) { // last page
			endPos = queryResult.length
			stPos = queryResult.length - dItems
			curPos = queryResult.length - dItems
		}
		$('#QueryTable').data('startpos', stPos); // update table index																															  
		$('#QueryTable').data('dispitems', dItems);
		ms = '<tbody>'
	}

	for (x = curPos; x < endPos; x++) { // for phrases within range

		if (firstPhrase) { // open row on the first phrase
			firstPhrase = false
			ms += '<tr class="cH"><td class="mPQ">'
			ms += queryResult.length.toLocaleString('en')+' matches'
			ms += '<br><br>'
			ms += '<div style="display: inline-flex;">'
			ms += '<input class="queryPageBtn" id="queryPrevPageBtn" type="button" value="<" data-click="queryShowPrevPage">'
			ms += '<input id="queryPosInput" type="tel" autocomplete="off" value="'+curPos+'">'
			ms += '<input class="queryPageBtn" id="queryNextPageBtn" type="button" value=">" data-click="queryShowNextPage">'
			ms += '</div>'
			ms += '<br>-'
			ms += '<br>'+nextBlock
			ms += '</td>'
			for (z = 0; z < gemArrCiph.length; z++) { // use compact layout
				curCiph = cipherList[ gemArrCiph[z] ]
				curCiphCol = (optColoredCiphers) ? 'hsl('+curCiph.H+' '+curCiph.S+'% '+curCiph.L+'% / 1)' : ''
				// ms += '<td class="hCVQ"><span class="hCV2" style="color: '+curCiphCol+'">'+curCiph.cipherName.replace(/ /g, "<br>")+'</span></td>' // color of cipher displayed in the table
				ms += '<td class="hCVQ" style="height: '+calcCipherNameHeightPx(curCiph.cipherName)+'px;"><span class="hCV2" style="color: '+curCiphCol+'">'
				ms += escHtml(curCiph.cipherName)+'</span></td>' // color of cipher displayed in the table
			}
			ms += "</tr>"
			curPos += dbPageItems
		}

		if (optAllowPhraseComments) {
			tmpComment = "" // reset
			commentMatch = (encodingMenuOpened) ? queryResult[x].match(/\[.+\]/g) : queryResult[x][1].match(/\[.+\]/g) // find comment
			if (commentMatch !== null) {
				tmpComment = commentMatch[0]
			}
			// comment first, phrase without comment and leading/trailing spaces
			dispPhrase = (encodingMenuOpened) ? '<span class="pCHT">'+escHtml(tmpComment)+'</span>' + escHtml(queryResult[x].replace(/\[.+\]/g, '').trim()) : '<span class="pCHT">'+escHtml(tmpComment)+'</span>' + escHtml(queryResult[x][1].replace(/\[.+\]/g, '').trim())
		} else {
			dispPhrase = (encodingMenuOpened) ? escHtml(queryResult[x]) : escHtml(queryResult[x][1])
		}
		var fullPhrase = (encodingMenuOpened) ? queryResult[x] : queryResult[x][1]
		var listed = (sHistory.indexOf(fullPhrase) > -1) ? ' listed' : '' // already in the History Table (a click on a match adds it)
		ms += '<tr><td class="hPQ' + listed + '" data-ind="'+x+'" title="'+escHtml(fullPhrase)+'">' + dispPhrase + '</td>' // phrase at index 1 (title + body both escaped)

		valPos = 2 // reset position for new phrase
		for (y = 0; y < gemArrCiph.length; y++) { // gemArrCiph contains indices of ciphers used for query
			curCiph = cipherList[ gemArrCiph[y] ]
			curCiphCol = (optColoredCiphers) ? 'hsl('+curCiph.H+' '+curCiph.S+'% '+curCiph.L+'% / 1)' : ''

			if (liveDatabaseMode == true) {
				gemVal = (encodingMenuOpened) ? curCiph.calcGematria(queryResult[x]) : curCiph.calcGematria(queryResult[x][1]) // recalculate displayed value
			} else {
				gemVal = queryResult[x][valPos] // value only
			}
			// if (gemVal == 0) gemVal = "-"
			valPos++ // increment value position

			if (gemVal === null) { // cipher not in the current db yet (precompute still streaming) — placeholder
				ms += '<td class="tCQ"><span class="gVQ" title="loading full cipher set…" style="color: hsl(0 0% 50% / '+alphaHlt+')"> … </span></td>'
				continue
			}

			// mSame - same cipher match, mCross - cross cipher match
			if ( gemVal == gemArr[y] ) {mSame = true} else {mSame = false} // if value is at the same index (meaning same cipher)
			if (gemArr.indexOf(gemVal) > -1) {mCross = true} else {mCross = false}

			ms += '<td class="tCQ">' // use instead of .tC to disable highlighting/blinking/hide effects on click

			if (mSame) { ms += '<span style="color: '+curCiphCol+'"' }
			else if (!mSame && mCross) { ms += '<span style="color: hsl(0deg 0% 50% / 1);"' }
			else if (!mSame && !mCross) {
				curCiphCol = (optColoredCiphers) ? 'hsl('+curCiph.H+' '+curCiph.S+'% '+curCiph.L+'% / '+alphaHlt+')' : 'hsl(0 0% 50% / '+alphaHlt+')'
				ms += '<span style="color: '+curCiphCol+'"'
			}
			ms += ' class="gVQ"> '+gemVal+' </span></td>' // number properties are available
		}
		ms += '</tr>'
	}

	ms += '</tbody></table>'
	if (scrollBarEvent) {
		document.getElementById("QueryTable").innerHTML = ms // update table only
	} else {
		document.getElementById("queryArea").innerHTML = ms
	}
	if (navigator.maxTouchPoints <= 1 && !scrollBarEvent) { // desktop: focus the modal so arrow keys navigate it (B+); typing snaps back to the phrase box
		var _qa = document.getElementById("queryArea")
		if (_qa) _qa.focus()
	}
}

function NumberArray() {
	var x, isNum
	pArr = sVal().split(" ")
	isNum = true
	for (x = 0; x < pArr.length; x++) {
		if (isNaN(pArr[x])) { // is not a number
			isNum = false
			break;
		} else {
			pArr[x] = Number(pArr[x])
		}
	}
	return isNum
}

function queryShowPrevPage() {
	st = Number( document.getElementById('queryPosInput').value ) - dbPageItems
	if (st < 0) {
		st = 0
		$(this).val(0)
	}
	n = $("#QueryTable").data("dispitems")
	$("#queryArea").html() // clear previous table
	updateDatabaseQueryTable(st, n) // redraw table at new position
	if (navigator.maxTouchPoints <= 1) document.getElementById("queryArea").focus() // keep the modal focused for arrow-key nav (B+)
}

function queryShowNextPage() {
	st = Number( document.getElementById('queryPosInput').value ) + dbPageItems
	if (st >= queryResult.length) {
		st = queryResult.length - (queryResult.length % dbPageItems) // last page
		if (queryResult.length % dbPageItems == 0) st -= dbPageItems // if total is divisible, no pagination for last element
		$(this).val(st);
	}
	n = $("#QueryTable").data("dispitems")
	$("#queryArea").html() // clear previous table
	updateDatabaseQueryTable(st, n) // redraw table at new position
	if (navigator.maxTouchPoints <= 1) document.getElementById("queryArea").focus() // keep the modal focused for arrow-key nav (B+)
}

function unloadDatabase() {
	clearDatabaseQueryTable()
	var curCiphArr = [] // save currently enabled cipher names (database)
	for (var n = 0; n < cipherList.length; n++) {
		if (curCiphArr.indexOf(cipherList[n].cipherName) == -1 && cipherList[n].enabled) {
			curCiphArr.push(cipherList[n].cipherName)
		}
	}
	updateTables() // update

	if (!liveDatabaseMode) { // restore ciphers only when precalculated database is unloaded
		/*
		cipherList = [...cipherListSaved] // restore initial ciphers
		interfaceHue = interfaceHueDefault // restore hue
		interfaceLit = interfaceLitDefault // restore saturation
		interfaceSat = interfaceSatDefault // restore lightness
		fontHue = fontHueDefault
		fontLit = fontLitDefault
		fontSat = fontSatDefault
		coderainHue = coderainHueDefault
		coderainLit = coderainLitDefault
		coderainSat = coderainSatDefault
		optGradientCharts = optGradientChartsDefault // restore gradient charts
		*/
		restoreCalcSettingsLocalStorage(true) // restore settings from localStorage
		$('#showExtraCiphOption').removeClass('hideValue') // show "Show Extra Ciphers" option
	}
	userDB = [] // clear previous DB
	userDBlive = [] // clear live DB

	document.getElementById("calcOptionsPanel").innerHTML = "" // clear menu panel
	initCalc() // reinit
	defaultCipherArray = [...defaultCipherArraySaved] // restore default ciphers choice
	disableAllCiphers()

	for (n = 0; n < cipherList.length; n++) { //enable previous ciphers choice if available (from database)
		if (curCiphArr.indexOf(cipherList[n].cipherName) > -1) {
			cipherList[n].enabled = true
			cur_chkbox = document.getElementById("cipher_chkbox"+n)
			if (cur_chkbox !== null) cur_chkbox.checked = true // update checkbox if present
		}
	}
	updateTables() // update tables
	updateInterfaceColor() // update interface color

	$("#queryDBbtn").addClass("hideValue") // hide query button
	$("#clearDBqueryBtn").addClass("hideValue") // clear button
	$("#unloadDBBtn").addClass("hideValue") // unload database button
	$("#btn-export-db-query").addClass("hideValue") // export button
	$("#edCiphBtn").removeClass("hideValue") // show "Edit Ciphers"
	$("#liveDBOption").removeClass("hideValue") // show "Live Database Mode"

	closeAllOpenedMenus() // close "Edit Ciphers"
	precalcDBLoaded = false // precalculated database unloaded, enable cipher rearrangement
	liveDatabaseMode = true // restore live database mode

	console.log("Database unloaded!")
	displayCalcNotification("Database unloaded!", 1000)
	return
}

// ============================ Pre-computed Database ============================

var cipherOrder = [] // cipher names in order of db.json columns

function loadPrecomputedDB(data) {
	cipherOrder = data.cipher_order
	userDB = data.data // already [phrase, v1, v2, ..., v69]
	precalcDBLoaded = true
	liveDatabaseMode = false
	// DO NOT lock ciphers — all 69 values present in every row

	$("#queryDBbtn").removeClass("hideValue")
	$("#clearDBqueryBtn").removeClass("hideValue")
	$("#unloadDBBtn").removeClass("hideValue")
	$("#btn-export-db-query").removeClass("hideValue")
	$("#liveDBOption").addClass("hideValue")
	closeAllOpenedMenus()

	console.log("Pre-computed Database loaded! (" + userDB.length + " entries, " + cipherOrder.length + " ciphers)")
	var loadedMsg = (typeof CALC_CONFIG !== 'undefined' && CALC_CONFIG.loadedMessage)
		? CALC_CONFIG.loadedMessage.replace("{count}", userDB.length.toLocaleString('en')).replace("{ciphers}", cipherOrder.length)
		: userDB.length.toLocaleString('en') + " entries × " + cipherOrder.length + " cyphers ready";
	displayCalcNotification(loadedMsg, 2500)
}

var fullDBLoaded = false
function swapToFullDB(fullData) { // progressive loading: replace the lite db with the full set
	if (!fullData || !fullData.cipher_order || !fullData.data) return
	cipherOrder = fullData.cipher_order
	userDB = fullData.data
	fullDBLoaded = true
	var _ind = document.getElementById("dbLoadIndicator"); if (_ind) _ind.style.display = "none" // background full done — hide the spinner
	console.log("Full precomputed DB swapped in (" + cipherOrder.length + " ciphers, " + userDB.length + " entries).")
	// If a results modal is open AND the last query used a cipher not in the lite db
	// (a "—" column), re-run it IN PLACE so those columns fill + matches/ranking update.
	// Single-threaded JS means this can't interrupt a running query — it runs between events.
	// Only surface the swap if the user was waiting on "…" cells (queried a not-yet-loaded
	// cipher early). Otherwise swap SILENTLY — the next query just uses the full set.
	if (document.getElementById("queryArea") !== null && queryHadUnloadedCipher) {
		var prevFilter = searchBarValue
		queryDatabase() // re-run in place to fill the "…" cells
		if (prevFilter) searchBarDBQuery(prevFilter) // restore the search-bar filter
		displayCalcNotification("all " + cipherOrder.length + " cyphers ready", 2000)
	}
}

var queryHadUnloadedCipher = false // true if the last query used a cipher not in the loaded db (progressive loading)

function getPrecomputedCipherPositions() {
	// Map each ENABLED cipher (in cipherList order = gemArr order) to its column index
	// in the loaded db.json cipher_order. Returns -1 for a cipher not in the current db
	// (e.g. a non-lite cipher enabled before the full set has streamed in) so the array
	// stays 1:1 aligned with gemArr/gemArrCiph. Callers treat -1 as "show —, don't score".
	var positions = []
	queryHadUnloadedCipher = false
	for (var i = 0; i < cipherList.length; i++) {
		if (cipherList[i].enabled) {
			var pos = cipherOrder.indexOf(cipherList[i].cipherName)
			if (pos === -1 && typeof formerCipherNames === "function") { // a db generated before a rename still carries the old column name
				var former = formerCipherNames(cipherList[i].cipherName)
				for (var f = 0; f < former.length && pos === -1; f++) pos = cipherOrder.indexOf(former[f])
			}
			positions.push(pos) // 0-based column, or -1 if not in current db
			if (pos === -1) queryHadUnloadedCipher = true
		}
	}
	return positions
}

// ============================ Live Database ============================

function calcLiveDatabase(arr) {
	var i, n
	var tmpArr = []
	userDB = [] // reset database values
	for (i = 0; i < arr.length; i++) {
		tmpArr = [] // reset
		tmpArr.push(arr[i]) // add phrase
		for (n = 0; n < cipherList.length; n++) {
			if (cipherList[n].enabled) {
				tmpArr.push(cipherList[n].calcGematria(arr[i])) // gematria value for each enabled cipher
			}
		}
		userDB.push(tmpArr) // add row with phrase and gematria for enabled ciphers
	}
}

function db_PhrLenStats(column = 1) { // phrase length statistics inside current database, column can be value[0] or matches[1]
	var pLenArr = [] // phrase length array
	var db = []
	if (precalcDBLoaded) {
		db = userDB // precalculated database
		for (i = 0; i < db.length; i++) {
			pLenArr.push(db[i][0].length) // read length of each phrase
		}
	} else {
		db = userDBlive // live database
		for (i = 0; i < db.length; i++) {
			pLenArr.push(db[i].length) // read length of each phrase
		}
	}
	var pStat = countMatches(pLenArr) // number of matches[1] for each value[0]
	pStat.sort(function(a, b) { // sort by score (descending)
		return b[column] - a[column]; // sort based on index 1 values, (b-a) descending order, (a-b) ascending
	});
	var res = ""
	for (i = 0; i < pStat.length; i++) {
		res += pStat[i][0]+','+pStat[i][1]+'\n'
	}
	res = res.slice(0,-1) // remove last new line
	copy(res)
	console.log("Copied to clipboard!")
}

function db_CopyPhrOfLen(low, up) { // copy phrases of length within range (inclusive) from database
	var pLenArr = [] // phrase length array
	var db = []
	if (precalcDBLoaded) {
		db = userDB // precalculated database
		for (i = 0; i < db.length; i++) {
			if (db[i][0].length >= low && db[i][0].length <= up) pLenArr.push(db[i][0]) // load phrase
		}
	} else {
		db = userDBlive // live database
		for (i = 0; i < db.length; i++) {
			if (db[i].length >= low && db[i].length <= up) pLenArr.push(db[i]) // load phrase
		}
	}
	var res = ""
	for (i = 0; i < pLenArr.length; i++) {
		res += pLenArr[i]+'\n'
	}
	res = res.slice(0,-1) // remove last new line
	copy(res)
	console.log("Copied to clipboard!")
}

function db_CopyWordRange(low, up) { // copy phrases that have specific amount of words within range (inclusive) from database
	var pLenArr = [] // phrase length array
	var tmp = []
	var db = []
	if (precalcDBLoaded) {
		db = userDB // precalculated database
		for (i = 0; i < db.length; i++) {
			tmp = db[i][0].split(' ')
			if (tmp.length >= low && tmp.length <= up) pLenArr.push(db[i][0]) // load phrase
		}
	} else {
		db = userDBlive // live database
		for (i = 0; i < db.length; i++) {
			tmp = db[i].split(' ')
			if (tmp.length >= low && tmp.length <= up) pLenArr.push(db[i]) // load phrase
		}
	}
	var res = ""
	for (i = 0; i < pLenArr.length; i++) {
		res += pLenArr[i]+'\n'
	}
	res = res.slice(0,-1) // remove last new line
	copy(res)
	console.log("Copied to clipboard!")
}

function db_ConvertProperCase() { // convert current database to Proper Case
	var i, n; var tmp = []; var tStr = ''; var out = 'CREATE_GEMATRO_DB\n'
	var db = []
	if (precalcDBLoaded) {
		db = userDB // precalculated database
	} else {
		db = userDBlive // live database
	}
	for (i = 0; i < db.length; i++) {
		tStr = ''
		if (precalcDBLoaded) { // current phrase to separate words
			tmp = db[i][0].split(' ')
		} else {
			tmp = db[i].split(' ')
		}
		for (n = 0; n < tmp.length; n++) { // build string, each first letter is capitalized
			tStr += tmp[n].substring(0,1).toUpperCase() + tmp[n].substring(1,tmp[n].length).toLowerCase() + ' '
		}
		out += tStr.trim() + '\n'
	}
	out = 'data:text/plain;charset=utf-8,'+encodeURIComponent(out.slice(0,-1)) // format as text file, remove last new line
	download("GEMATRO_DB_PROPER_CASE_"+getTimestamp()+".txt", out); // download file
}

function createDictFromFile(file) {
	var i; var reader = new FileReader()
	var sb = "" // string builder
	reader.onload = (event) => { // actions to perform after file is read
		file = event.target.result // full file contents
		// new line, tabs, sequential spaces, sequential dash, remove punctuation and numbers
		file = file.replace(/\r\n|\n/g, ' ').replace(/\t/g, ' ').replace(/ +/g, ' ').replace(/\-+/g, '-').replace(/[.,\/#!$%\^&\*;:{}=_`~()"\?\|@\(\)\[\]/<>0123456789]/g, '')
		var wordList = file.split(' ') // to string array, space as separator
		
		var uniqueList = []
		var lowercaseList = []
		for (i = 0; i < wordList.length; i++) {
			if (lowercaseList.indexOf(wordList[i].toLowerCase()) == -1 && wordList[i].length > 0) {
				lowercaseList.push(wordList[i].toLowerCase()) // avoid "word" and "Word" duplicates
				uniqueList.push(wordList[i])
			}
		}
		uniqueList.sort( (a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'}) ) // sort ascending, case insensitive
		if (uniqueList.indexOf('-') > -1) uniqueList.splice(uniqueList.indexOf('-'), 1) // remove '-'

		var o = ''
		for (i = 0; i < uniqueList.length; i++) {
			o += uniqueList[i]+'\n'
		}
		o = 'data:text/plain;charset=utf-8,'+encodeURIComponent('CREATE_GEMATRO_DB\n' + o.slice(0,-1)) // format as text file
		download("GEMATRO_DB_DICT_"+getTimestamp()+".txt", o); // download file
	}
	reader.onerror = (event) => {
		alert(event.target.error.name)
	};
	reader.readAsText(file) // issue command to start reading file
}