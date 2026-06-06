(function () {
  // Global config settings
  const n = 10;
  let frames = [];
  let names = new Set();
  let color = getColorForPage;
  const formatValue = d => d3.format(",.1f")(d) + "%";

  // Dimensions
  const width = 1100;
  const barSize = 48;
  const marginTop = 20;
  const marginRight = 100;
  const marginBottom = 20;
  const marginLeft = 300;
  const height = marginTop + barSize * n + marginBottom;

  const x = d3.scaleLinear().range([marginLeft, width - marginRight]);
  const y = d3.scaleBand()
    .domain(d3.range(n + 1))
    .rangeRound([marginTop, marginTop + barSize * n])
    .padding(0.2);

  const svg = d3.select("#chart")
    .append("svg")
    .attr("viewBox", [0, 0, width, height])
    .attr("width", width)
    .attr("height", height);

  const tooltip = d3.select("#tooltip");

  const grid = svg.append("g")
    .attr("class", "grid")
    .attr("transform", `translate(0,${marginTop})`);

  const axis = svg.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${marginTop})`);

  const dateLabel = svg.append("text")
    .attr("class", "date-label")
    .attr("x", width - marginRight)
    .attr("y", height - marginBottom)
    .attr("text-anchor", "end");

  // State
  let currentDataset = "global"; // "global" or "australian"
  let datasets = { global: null, australian: null };
  let frameIndex = 0;
  let playing = false; // Start paused as requested by user
  let timer = null;
  let currentFrameMs = 1200;

  const slider = document.getElementById("frame-slider");
  const frameLabel = document.getElementById("frame-label");
  const playPauseBtn = document.getElementById("play-pause");
  const replayBtn = document.getElementById("replay");
  const speedButtons = document.querySelectorAll(".speed-btn");
  const tabButtons = document.querySelectorAll(".tab-btn");

  // Load and bundle both datasets in parallel
  Promise.all([
    d3.json("global_impact_data.json"),
    d3.json("au_impact_data.json")
  ]).then(([globalData, auData]) => {
    datasets.global = globalData;
    datasets.australian = auData;

    // Initialize with global dataset
    loadDataset("global");

    // Initialize speed controls
    speedButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        speedButtons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentFrameMs = Number(btn.getAttribute("data-speed"));
      });
    });

    // Initialize Tab Toggle Controls
    tabButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-target");
        if (target === currentDataset) return;
        
        tabButtons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");

        // Load the chosen dataset, preserving current playback timeline
        loadDataset(target);
      });
    });

    // Check playing state before starting tick loop
    if (playing) {
      timer = setTimeout(tick, currentFrameMs);
    } else {
      // Set button visual state to Play (since we start paused)
      playPauseBtn.innerHTML = "Play <svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='currentColor' class='btn-icon'><path d='M8 5v14l11-7z'/></svg>";
      playPauseBtn.className = "play";
    }

    // Keyboard navigation (ArrowLeft and ArrowRight) when paused
    window.addEventListener("keydown", (event) => {
      if (playing) return; // Only enable keyboard month shifting when paused

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (frameIndex > 0) {
          renderFrame(frameIndex - 1, false);
        }
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (frameIndex < frames.length - 1) {
          renderFrame(frameIndex + 1, false);
        }
      }
    });
  }).catch(err => {
    console.error("Error loading JSON dataset records:", err);
  });

  function loadDataset(key) {
    currentDataset = key;
    const data = datasets[key];

    frames = data.frames;

    // Collect all page names for stable color mappings
    names = new Set();
    for (const frame of frames) {
      for (const bar of frame.bars) names.add(bar.name);
    }
    // color is now getColorForPage, which is fully stable and deterministic

    slider.max = String(frames.length - 1);

    // Refresh rendering instantly
    renderFrame(frameIndex, false);
  }

  slider.addEventListener("input", () => {
    stop();
    renderFrame(Number(slider.value), false);
  });

  function topBars(frame) {
    return [...frame.bars]
      .sort((a, b) => b.value - a.value)
      .slice(0, n);
  }

  function drawGrid(animate, t) {
    const gridAxis = d3.axisTop(x)
      .ticks(width / 200)
      .tickSize(-barSize * n)
      .tickFormat("");

    if (animate) {
      grid.transition(t).call(gridAxis);
    } else {
      grid.call(gridAxis);
    }
    grid.select(".domain").remove();
    grid.selectAll(".tick line")
      .attr("stroke", "#e2e8f0")
      .attr("stroke-dasharray", "3,3");
  }

  function formatDateString(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-");
    if (parts.length !== 2) return dateStr;
    const year = parts[0];
    const monthNum = parseInt(parts[1], 10);
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (monthNum >= 1 && monthNum <= 12) {
      return `${monthNames[monthNum - 1]} ${year}`;
    }
    return dateStr;
  }

  // Helper to clean name display (e.g. removing trailing parentheses from names/topics)
  function cleanDisplayName(name) {
    if (!name) return "";
    return name.replace(/\s*\(.*\)$/, "");
  }

  // Helper to resolve relevant emojis for prominent pages or sources
  function getEmojiForPage(name) {
    if (!name) return "";
    const lowerName = name.toLowerCase();

    // Greta Thunberg / School strike for climate (Girl)
    if (lowerName.includes("greta thunberg") || lowerName.includes("school strike for climate")) return "👧 ";

    // Prominent Women (Woman)
    const women = [
      "ruby rose", "vivienne westwood", "liz gunn", "gail bradbrook", 
      "claudia sheinbaum", "brigitte bardot", "judith curry",
      "kamala harris", "jacinda ardern", "heather graham", "cameron diaz", "meghan mccain",
      "candace owens", "sheryl crow", "alexandria ocasio-cortez", "joanne nova", "julia roberts",
      "allegra spender", "greta scacchi", "sam mostyn", "fatima payman", "liz truss", "billie eilish", "joanna lumley", "marsha hunt"
    ];
    if (women.some(woman => lowerName.includes(woman))) {
      return "👩 ";
    }

    // Prominent Men (Man)
    const men = [
      "elon musk", "musk", "trump", "charles iii", "bill gates", "gates", 
      "obama", "biden", "al gore", "joe biden", "barack obama", "stephen hawking", 
      "bret stephens", "bernie sanders", "yvon chouinard", "andrew cuomo", 
      "david icke", "charlie kirk", "george shultz", "frank luntz", 
      "rex murphy", "mike johnson", "charles, prince of wales",
      "william nordhaus", "barnaby joyce", "boy george", "arnold schwarzenegger", "gary england", "angus taylor",
      "kevin rudd", "ben shapiro", "paul hellyer", "russell brand", "alan jones", "pete buttigieg",
      "boris johnson", "jake gyllenhaal", "freeman dyson", "bill clinton", "james hansen", 
      "david attenborough", "albert ii", "prince of monaco", "jake angeli",
      "tony abbott", "kirk hammett", "will ashcroft", "rainn wilson", "luiz inácio lula da silva", "james lovelock", "charles koch", "bob katter"
    ];
    if (men.some(man => lowerName.includes(man))) {
      return "👨 ";
    }

    // Popes (Old Man)
    if (lowerName.includes("pope") || lowerName.includes("francis") || lowerName.includes("leo xiii") || lowerName.includes("leo xiv")) {
      return "👴 ";
    }

    // Floods / water deluges / sea levels / island nations (Water Wave)
    if (lowerName.includes("flood") || lowerName.includes("flooding") || 
        lowerName.includes("deluge") || lowerName.includes("inundation") ||
        lowerName.includes("sea level") || lowerName.includes("maldives") ||
        lowerName.includes("kiribati") || lowerName.includes("island country") ||
        lowerName.includes("madagascar") || lowerName.includes("climate change in tuvalu") ||
        lowerName.includes("arctic sea ice decline")) {
      return "🌊 ";
    }

    // Animals (Polar Bear / Rat / Bird / Ant / Shark / Whale / Lizard / Wolf / Butterfly / Platypus)
    if (lowerName.includes("polar bear")) {
      return "🐻‍❄️ ";
    }
    if (lowerName.includes("bramble cay melomys")) {
      return "🐀 ";
    }
    if (lowerName.includes("tree swallow")) {
      return "🐦 ";
    }
    if (lowerName.includes("nothomyrmecia")) {
      return "🐜 ";
    }
    if (lowerName.includes("siberian accentor")) {
      return "🐦 ";
    }
    if (lowerName.includes("greenland shark")) {
      return "🦈 ";
    }
    if (lowerName.includes("blue whale")) {
      return "🐋 ";
    }
    if (lowerName.includes("komodo dragon")) {
      return "🦎 ";
    }
    if (lowerName.includes("thylacine")) {
      return "🐺 ";
    }
    if (lowerName.includes("bogong moth")) {
      return "🦋 ";
    }
    if (lowerName.includes("platypus")) {
      return "🦆🦫 ";
    }

    // Cape Town water crisis / Droughts (Leafless Tree)
    if (lowerName.includes("cape town water crisis") || lowerName.includes("drought")) {
      return "🪵 ";
    }

    // Water Droplet
    if (lowerName.includes("water cycle") || lowerName.includes("water conservation")) {
      return "💧 ";
    }

    // Films / Movies / TV Shows (Clapperboard)
    const movies = [
      "don't look up", "tenet", "aquaman", "film", "movie",
      "when you're lost in the darkness", "the day after tomorrow", 
      "ready player one", "a.i. artificial intelligence", "geostorm", "finding dory",
      "treehouse of horror xxxiii", "big little lies", "snowpiercer", "kingsman",
      "bo burnham: inside", "ragnarok", "the tomorrow war", "jung e", "extrapolations"
    ];
    if (movies.some(movie => lowerName.includes(movie))) {
      return "🎬 ";
    }

    // Greenhouse / Air Pollution / Transport / Industry (Factory)
    if (lowerName.includes("greenhouse") || lowerName.includes("carbon dioxide") || 
        lowerName.includes("co2") || lowerName.includes("air pollution") || 
        lowerName.includes("air popultion") || lowerName.includes("pollution") ||
        lowerName.includes("petroleum") || lowerName.includes("environmental impact of transport") ||
        lowerName.includes("contrail") || lowerName.includes("fossil fuel")) {
      return "🏭 ";
    }

    // Hurricanes / Storms / Hypercanes (Tornado)
    if (lowerName.includes("hurricane beryl") || lowerName.includes("storm surge") || lowerName.includes("hypercane") ||
        lowerName.includes("late december 2022 north american winter storm") || lowerName.includes("hurricane helene")) {
      return "🌪️ ";
    }

    // Great Barrier Reef & Bleaching (Coral)
    if (lowerName.includes("great barrier reef") || lowerName.includes("coral bleaching")) {
      return "🪸 ";
    }

    // Forests / Habitat (Deciduous Tree)
    if (lowerName.includes("habitat destruction") || lowerName.includes("north cascades national park") ||
        lowerName.includes("rspb minsmere") || lowerName.includes("rspb dearne valley old moor") ||
        lowerName.includes("deforestation") || lowerName.includes("amazon rainforest")) {
      return "🌳 ";
    }

    // Heat waves, bushfires, wildfires, general fires
    if (lowerName.includes("heat wave") || lowerName.includes("heatwave") || lowerName.includes("bushfire") || 
        lowerName.includes("wildfire") || lowerName.includes("fire") || lowerName.includes("conflagration") ||
        lowerName.includes("black friday")) {
      return "🔥 ";
    }

    // UN Flag: Global / International UN initiatives & bodies (UN, UNFCCC, IPCC, COP conferences, Paris/Kyoto, Sustainable Development Goals, World Environment Day)
    if (lowerName.includes("sustainable development goals") || lowerName.includes("world environment day") ||
        lowerName.includes("united nations") || lowerName.includes("intergovernmental panel") || 
        lowerName.includes("unfccc") || lowerName.includes("ipcc") || lowerName.includes("paris agreement") || 
        lowerName.includes("kyoto protocol") || lowerName.includes("climate change conference") || 
        lowerName.includes("cop ") || lowerName.match(/\bcop\d+/) ||
        lowerName.includes("world food day") || lowerName.includes("day of eight billion")) {
      return "🇺🇳 ";
    }

    // Little Ice Age, general glaciers/ice sheets/ice cores
    if (lowerName.includes("little ice age") || lowerName.includes("ice core") || lowerName.includes("ice sheet") || 
        lowerName.includes("glacier") || lowerName.includes("antarctic") || lowerName.includes("arctic")) {
      return "🧊 ";
    }

    return "";
  }

  function getColorForPage(name) {
    const emoji = getEmojiForPage(name).trim();

    // 1. Greta Thunberg (Girl emoji)
    if (emoji === "👧") {
      return "#f28e2b"; // Original Tableau 10 orange
    }

    // 2. Prominent Women (Woman emoji)
    if (emoji === "👩") {
      return "#f6a870"; // Soft warm orange
    }

    // 3. Prominent Men (Man emoji) & Popes (Old Man emoji)
    if (emoji === "👨" || emoji === "👴") {
      return "#f9c499"; // Soft warm muted orange
    }

    // 4. UN Flag (UN emoji)
    if (emoji === "🇺🇳") {
      return "#009EDB"; // Official UN Blue
    }

    // 5. Factory emoji
    if (emoji === "🏭") {
      return "#b07aa1"; // Original Tableau 10 purple/pink
    }

    // 6. Animals & Deciduous Tree emoji
    const animalEmojis = ["🐻‍❄️", "🐀", "🐦", "🐜", "🦈", "🐋", "🦎", "🐺", "🦋", "🦆🦫"];
    if (emoji === "🌳" || animalEmojis.includes(emoji)) {
      return "#59a14f"; // Original Tableau 10 green
    }

    // 7. Fire emoji
    if (emoji === "🔥") {
      return "#e15759"; // Original Tableau 10 red
    }

    // 7.5 Wave emoji
    if (emoji === "🌊") {
      return "#4e79a7"; // Original Tableau 10 blue
    }

    // 8. Water Droplet emoji
    if (emoji === "💧") {
      return "#76b7b2"; // Original Tableau 10 cyan/teal
    }

    // 9. Leafless Tree / Naked Tree emoji
    if (emoji === "🪵") {
      return "#9c755f"; // Original Tableau 10 brown
    }

    // 10. Coral emoji (Great Barrier Reef)
    if (emoji === "🪸") {
      return "#ff9da7"; // Original Tableau 10 light pink/coral
    }

    // 11. Tornado emoji (Storms/Hurricanes)
    if (emoji === "🌪️") {
      return "#4e79a7"; // Original Tableau 10 blue
    }

    // 12. Ice emoji (Glaciers/Ice)
    if (emoji === "🧊") {
      return "#a0cbe8"; // Original Tableau 10 light blue
    }

    // 13. Clapperboard emoji (Movies)
    if (emoji === "🎬") {
      return "#edc948"; // Original Tableau 10 yellow
    }

    // 14. Pages without emojis (or any other unhandled emojis) - variations of grey
    const grays = [
      "#94a3b8", // Slate 400
      "#64748b", // Slate 500
      "#475569", // Slate 600
      "#78909c", // Blue Grey 400
      "#546e7a", // Blue Grey 600
      "#8e8e93", // System Gray
      "#a1a1aa", // Zinc 400
      "#71717a"  // Zinc 500
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % grays.length;
    return grays[index];
  }

  function renderFrame(index, animate) {
    if (!frames || !frames.length) return;
    frameIndex = index;
    slider.value = String(index);
    const formattedDate = formatDateString(frames[index].date);
    frameLabel.textContent = formattedDate;
    dateLabel.text(formattedDate);

    // Cancel and interrupt any active transitions on the elements (and their child nodes)
    // to prevent conflicts, ghosting, or zombie states when manually dragging the slider
    svg.selectAll("g.bar").interrupt();
    svg.selectAll("g.bar rect").interrupt();
    svg.selectAll("g.bar text").interrupt();
    axis.interrupt();
    grid.interrupt();

    const bars = topBars(frames[index]);
    const labelPadding = 12;
    const halfBar = y.bandwidth() / 2;

    // RULE: Dynamic x-scale domain so that the largest bar is always 100% of the chart width
    const maxValue = d3.max(bars, d => d.value) || 1;
    x.domain([0, maxValue]);

    // Handle transition setup
    let t;
    if (animate) {
      t = svg.transition().duration(currentFrameMs).ease(d3.easeLinear);
      axis.transition(t)
        .call(d3.axisTop(x).ticks(width / 200).tickFormat(formatValue));
    } else {
      axis.call(d3.axisTop(x).ticks(width / 200).tickFormat(formatValue));
    }
    axis.select(".domain").remove();

    // Draw the background grid
    drawGrid(animate, t);

    const bar = svg.selectAll("g.bar")
      .data(bars, d => d.name)
      .join(
        enter => {
          const g = enter.append("g")
            .attr("class", "bar")
            .style("cursor", "pointer")
            .on("mouseover", function (event, d) {
              tooltip.transition()
                .duration(150)
                .style("opacity", 0.95);
              const emoji = getEmojiForPage(d.name);
              const cleanedName = cleanDisplayName(d.name);
              tooltip.html(`<strong>${emoji}${cleanedName}</strong>`)
                .style("left", (event.pageX + 15) + "px")
                .style("top", (event.pageY - 28) + "px");
              d3.select(this).select("rect").style("filter", "brightness(0.9) drop-shadow(0 4px 6px rgba(0, 0, 0, 0.12))");
            })
            .on("mousemove", function (event) {
              tooltip
                .style("left", (event.pageX + 15) + "px")
                .style("top", (event.pageY - 28) + "px");
            })
            .on("mouseout", function () {
              tooltip.transition()
                .duration(150)
                .style("opacity", 0);
              d3.select(this).select("rect").style("filter", "drop-shadow(0 2px 4px rgba(0, 0, 0, 0.04))");
            });
          
          g.append("rect")
            .attr("fill", d => color(d.name))
            .attr("height", y.bandwidth())
            .attr("rx", 6) // Beautiful modern rounded corners
            .attr("ry", 6)
            .attr("x", x(0))
            .attr("y", 0);

          // Truncated clean labels on the left of the axis
          g.append("text")
            .attr("class", "bar-label")
            .attr("x", x(0) - labelPadding)
            .attr("y", halfBar)
            .attr("text-anchor", "end")
            .text(d => {
              const emoji = getEmojiForPage(d.name).trim();
              const cleanedName = cleanDisplayName(d.name);
              const label = cleanedName.length > 30 ? cleanedName.slice(0, 28) + "..." : cleanedName;
              return label + (emoji ? " " + emoji : "");
            });

          g.append("text")
            .attr("class", "bar-value")
            .attr("text-anchor", "start")
            .attr("y", halfBar);

          if (animate) {
            g.attr("transform", `translate(0,${y(n)})`) // start below the bottom
              .style("opacity", 0);
            g.select("rect").attr("width", 0);
            g.select(".bar-value").text(formatValue(0));
          } else {
            g.style("opacity", 1);
          }

          return g;
        },
        update => update.on("mouseover", function (event, d) {
          tooltip.transition()
            .duration(150)
            .style("opacity", 0.95);
          const emoji = getEmojiForPage(d.name);
          const cleanedName = cleanDisplayName(d.name);
          tooltip.html(`<strong>${emoji}${cleanedName}</strong>`)
            .style("left", (event.pageX + 15) + "px")
            .style("top", (event.pageY - 28) + "px");
          d3.select(this).select("rect").style("filter", "brightness(0.9) drop-shadow(0 4px 6px rgba(0, 0, 0, 0.12))");
        }),
        exit => {
          if (animate) {
            return exit.transition()
              .duration(currentFrameMs)
              .ease(d3.easeLinear)
              .attr("transform", `translate(0,${y(n)})`) // slide down
              .style("opacity", 0)
              .remove();
          } else {
            return exit.remove(); // Remove immediately when dragging manually
          }
        }
      );

    if (animate) {
      bar.transition(t)
        .attr("transform", (d, i) => `translate(0,${y(i)})`)
        .style("opacity", 1);

      bar.select("rect").transition(t)
        .attr("width", d => x(d.value) - x(0));

      bar.select(".bar-value").transition(t)
        .attr("x", d => x(d.value) + labelPadding)
        .tween("text", function (d) {
          const node = this;
          const current = Number(node.textContent.replace(/[%|]/g, "")) || 0;
          const i = d3.interpolateNumber(current, d.value);
          return tick => { node.textContent = formatValue(i(tick)); };
        });
      return;
    }

    bar.attr("transform", (d, i) => `translate(0,${y(i)})`)
      .style("opacity", 1);
    bar.select("rect")
      .attr("width", d => x(d.value) - x(0));
    bar.select(".bar-value")
      .attr("x", d => x(d.value) + labelPadding)
      .text(d => formatValue(d.value));
  }

  function tick() {
    if (!frames || frameIndex >= frames.length - 1) {
      stop();
      playPauseBtn.innerHTML = "Play <svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='currentColor' class='btn-icon'><path d='M8 5v14l11-7z'/></svg>";
      playPauseBtn.className = "play";
      return;
    }
    renderFrame(frameIndex + 1, true);
    timer = setTimeout(tick, currentFrameMs);
  }

  function play() {
    if (!frames) return;
    if (frameIndex >= frames.length - 1) {
      frameIndex = -1;
    }
    playing = true;
    playPauseBtn.innerHTML = "Pause <svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='currentColor' class='btn-icon'><path d='M6 19h4V5H6v14zm8-14v14h4V5h-4z'/></svg>";
    playPauseBtn.className = "pause";
    tick();
  }

  function stop() {
    playing = false;
    clearTimeout(timer);
    timer = null;
    if (frames && frameIndex < frames.length - 1) {
      playPauseBtn.innerHTML = "Play <svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='currentColor' class='btn-icon'><path d='M8 5v14l11-7z'/></svg>";
      playPauseBtn.className = "play";
    }
  }

  playPauseBtn.addEventListener("click", () => {
    if (!frames) return;
    if (frameIndex >= frames.length - 1 && !playing) {
      frameIndex = -1;
      play();
      return;
    }
    if (playing) stop();
    else play();
  });

  replayBtn.addEventListener("click", () => {
    stop();
    renderFrame(0, false);
    play();
  });
})();
