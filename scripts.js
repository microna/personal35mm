document.querySelectorAll("[data-current-year]").forEach((el) => {
  el.textContent = new Date().getFullYear();
});

window.addEventListener("load", function () {
  gsap.registerPlugin(ScrollTrigger);

  const pageContainer = document.querySelector(".container");

  // Smooth (Locomotive) scrolling only on desktop with a mouse. Phones and tablets
  // keep native scrolling: Locomotive falls back to native there anyway, and
  // proxying ScrollTrigger through it made the page jump on every refresh.
  const useSmooth =
    window.innerWidth >= 1024 && !window.matchMedia("(pointer: coarse)").matches;
  const scrollerTarget = useSmooth ? "[data-scroll-container]" : window;
  let scroller = null;

  if (useSmooth) {
  window.scrollTo(0, 0);
  pageContainer.setAttribute("data-scroll-container", "");

  scroller = new LocomotiveScroll({
    el: pageContainer,
    smooth: true,
    getDirection: true
  });

  scroller.on("scroll", function (t) {
    document.documentElement.setAttribute("data-direction", t.direction);
  });

  scroller.on("scroll", ScrollTrigger.update);

  ScrollTrigger.scrollerProxy(pageContainer, {
    scrollTop(value) {
      return arguments.length
        ? scroller.scrollTo(value, 0, 0)
        : scroller.scroll.instance.scroll.y;
    },
    getBoundingClientRect() {
      return {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight
      };
    },
    pinType: pageContainer.style.transform ? "transform" : "fixed"
  });
  }

  // Pinning and horizontal scrolling — desktop only
  if (window.innerWidth >= 768) {
    const horizontalSections = document.querySelectorAll(".horizontal-scroll");
    horizontalSections.forEach((horizontalSection) => {
      const pinWrap = horizontalSection.querySelector(".pin-wrap");
      const pinWrapWidth = pinWrap.offsetWidth;
      const horizontalScrollLength = pinWrapWidth - window.innerWidth;
      gsap.to(pinWrap, {
        scrollTrigger: {
          scroller: scrollerTarget,
          scrub: true,
          trigger: horizontalSection,
          pin: true,
          start: "top top",
          end: () => `+=${pinWrap.offsetWidth - window.innerWidth}`,
          invalidateOnRefresh: true
        },
        x: () => -(pinWrap.offsetWidth - window.innerWidth),
        ease: "none"
      });
    });
  }

  /* COLOR CHANGER */
  const scrollColorElems = document.querySelectorAll("[data-bgcolor]");
  scrollColorElems.forEach((colorSection, i) => {
    const prevBg   = i === 0 ? "" : scrollColorElems[i - 1].dataset.bgcolor;
    const prevText = i === 0 ? "" : scrollColorElems[i - 1].dataset.textcolor;

    ScrollTrigger.create({
      trigger: colorSection,
      scroller: scrollerTarget,
      start: "top 50%",
      onEnter: () =>
        gsap.to("body", {
          backgroundColor: colorSection.dataset.bgcolor,
          color: colorSection.dataset.textcolor,
          overwrite: "auto"
        }),
      onLeaveBack: () =>
        gsap.to("body", {
          backgroundColor: prevBg,
          color: prevText,
          overwrite: "auto"
        })
    });
  });

  if (scroller) ScrollTrigger.addEventListener("refresh", () => scroller.update());
  ScrollTrigger.refresh();

  // Heading sizes depend on the web font; re-measure pin lengths once it's in
  document.fonts.ready.then(() => ScrollTrigger.refresh());

  // Refresh Locomotive + GSAP on resize; reload on breakpoint cross so
  // horizontal-scroll initialisation stays correct.
  let prevMobile = window.innerWidth < 768;
  let prevWidth = window.innerWidth;
  let resizeTimer;
  // Mobile browsers fire resize whenever the address bar shows/hides while
  // scrolling; only a width change (rotation, window resize) needs a re-layout.
  ScrollTrigger.config({ ignoreMobileResize: true });
  window.addEventListener("resize", () => {
    if (window.innerWidth === prevWidth) return;
    prevWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const isMobile = window.innerWidth < 768;
      const nowSmooth = window.innerWidth >= 1024 && !window.matchMedia("(pointer: coarse)").matches;
      if (isMobile !== prevMobile || nowSmooth !== useSmooth) {
        location.reload();
        return;
      }
      if (scroller) scroller.update();
      ScrollTrigger.refresh();
    }, 250);
  });
});
