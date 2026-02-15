"use client";

import Link from "next/link";
import { Download, ArrowRight, Github, Sparkles, Zap, Shield, Twitter, Linkedin, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FaLinux, FaWindows, FaApple } from "react-icons/fa6";

export default function InstallPage() {
  const [scrollY, setScrollY] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [showCustomCursor, setShowCustomCursor] = useState(false);
  const [mouseGlow, setMouseGlow] = useState({ x: 50, y: 20 });
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 1300);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const updateCursorMode = () => setShowCustomCursor(mediaQuery.matches);

    updateCursorMode();
    mediaQuery.addEventListener("change", updateCursorMode);

    return () => {
      mediaQuery.removeEventListener("change", updateCursorMode);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;

    const handleMouseForGlow = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setMouseGlow({
          x: (e.clientX / window.innerWidth) * 100,
          y: (e.clientY / window.innerHeight) * 100,
        });
      });
    };

    window.addEventListener("mousemove", handleMouseForGlow, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", handleMouseForGlow);
    };
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Custom cursor tracking
  useEffect(() => {
    if (!showCustomCursor) return;

    const cursor = document.querySelector('.custom-cursor') as HTMLElement;
    if (!cursor) return;

    let mouseX = 0;
    let mouseY = 0;
    let cursorX = 0;
    let cursorY = 0;

    const handleMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    const animateCursor = () => {
      cursorX += (mouseX - cursorX) * 0.2;
      cursorY += (mouseY - cursorY) * 0.2;

      cursor.style.left = `${cursorX}px`;
      cursor.style.top = `${cursorY}px`;

      requestAnimationFrame(animateCursor);
    };

    window.addEventListener('mousemove', handleMouseMove);
    animateCursor();

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [showCustomCursor]);

  // Parallax effect
  const parallaxY = scrollY * 0.5;
  
  // Navbar transform based on scroll
  const isScrolled = scrollY > 50;
  const navHeight = isScrolled ? 56 : 64;
  const navPadding = isScrolled ? 16 : 24;
  const navRounded = 24;

  if (isLoading) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-[#08090d]">
        <style jsx global>{`
          html, body {
            background: #08090d !important;
          }
        `}</style>
        {showCustomCursor && <div className="custom-cursor" />}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/2 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-purple-500/16 blur-[140px]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.12),transparent_56%)]" />
          <div
            className="absolute inset-0 opacity-12"
            style={{
              backgroundImage:
                "linear-gradient(rgba(139,92,246,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.05) 1px, transparent 1px)",
              backgroundSize: "72px 72px",
              maskImage: "radial-gradient(circle at center, black 18%, transparent 84%)",
            }}
          />
        </div>
        <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-6">
          <div className="w-full max-w-md rounded-[28px] border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl shadow-[0_22px_56px_rgba(0,0,0,0.42)] text-center">
            <div className="mx-auto mb-6 h-20 w-20 rounded-2xl border border-purple-300/25 bg-gradient-to-br from-white/[0.1] to-purple-500/[0.08] flex items-center justify-center shadow-[0_0_45px_rgba(139,92,246,0.35)]">
              <span className="text-4xl font-bold bg-gradient-to-br from-white to-purple-200 bg-clip-text text-transparent">C</span>
            </div>

            <h1 className="text-2xl md:text-3xl font-bold mb-2">Preparing Moufida</h1>
            <p className="text-gray-400 text-sm md:text-base mb-6">Starting your local-first workspace</p>

            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-purple-500 to-violet-400 animate-[pulse_1.2s_ease-in-out_infinite]" />
            </div>

            <div className="mt-3 text-[11px] text-gray-500">Secure boot • no cloud dependency</div>
            </div>
          </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#08090d] text-white">
      <style jsx global>{`
        html, body {
          background: #08090d !important;
        }
      `}</style>
      {/* Custom cursor */}
      {showCustomCursor && <div className="custom-cursor" />}
      
      {/* Enhanced background with better lighting */}
      <div className="fixed inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(520px circle at ${mouseGlow.x}% ${mouseGlow.y}%, rgba(168,85,247,0.18), rgba(168,85,247,0.06) 35%, transparent 70%)`,
            transition: "background 180ms ease-out",
          }}
        />

        {/* Primary light source - top center */}
        <div 
          className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(139,92,246,0.12) 0%, rgba(139,92,246,0.06) 40%, transparent 70%)",
            transform: `translate(-50%, ${parallaxY * 0.3}px)`,
            filter: "blur(80px)"
          }}
        />
        
        {/* Secondary accent lights */}
        <div 
          className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-purple-500/[0.08] blur-[100px] glow-pulse"
          style={{ transform: `translateY(${parallaxY * 0.3}px)` }}
        />
        <div 
          className="absolute bottom-1/4 right-1/4 w-80 h-80 rounded-full bg-violet-600/[0.06] blur-[90px] glow-pulse"
          style={{ transform: `translateY(${-parallaxY * 0.2}px)`, animationDelay: '1s' }}
        />
        <div 
          className="absolute top-1/2 right-1/3 w-64 h-64 rounded-full bg-fuchsia-500/[0.04] blur-[80px] glow-pulse"
          style={{ animationDelay: '0.5s' }}
        />
        
        {/* Subtle gradient overlay */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.08),transparent_50%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(168,85,247,0.05),transparent_50%)]" />
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(rgba(139,92,246,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.04) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
            maskImage: "radial-gradient(circle at center, black 25%, transparent 85%)",
          }}
        />
      </div>

      {/* Header with glass effect and scroll animation */}
      <header 
        className="fixed left-1/2 -translate-x-1/2 z-50 transition-all duration-500 ease-out"
        style={{
          top: isScrolled ? 12 : 0,
          width: isScrolled ? 'calc(100% - 48px)' : '100%',
          maxWidth: isScrolled ? '1200px' : '100%',
          borderRadius: `${navRounded}px`,
          background: isScrolled ? "rgba(8, 9, 13, 0.8)" : "rgba(8, 9, 13, 0.7)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          border: isScrolled ? "1px solid rgba(139, 92, 246, 0.2)" : "none",
          borderBottom: isScrolled ? "1px solid rgba(139, 92, 246, 0.2)" : "1px solid rgba(255, 255, 255, 0.08)",
          boxShadow: isScrolled ? "0 8px 32px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(139, 92, 246, 0.1) inset" : "none"
        }}
      >
        <nav 
          className="max-w-7xl mx-auto flex items-center justify-between transition-all duration-500"
          style={{
            height: `${navHeight}px`,
            paddingLeft: `${navPadding}px`,
            paddingRight: `${navPadding}px`
          }}
        >
          <Link 
            href="/" 
            className="font-bold tracking-tight hover:text-purple-300 transition-all duration-300"
            style={{ fontSize: isScrolled ? '18px' : '20px' }}
          >
            Moufida
          </Link>
          <div className="flex items-center gap-8">
            <Link href="#features" className="text-sm text-gray-400 hover:text-white transition-all duration-300 hover:-translate-y-0.5">
              Features
            </Link>
            <Link href="#download" className="text-sm text-gray-400 hover:text-white transition-all duration-300 hover:-translate-y-0.5">
              Download
            </Link>
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-400 hover:text-white transition-all duration-300 hover:rotate-12 hover:scale-110"
            >
              <Github className="w-5 h-5" />
            </a>
          </div>
        </nav>
      </header>

      {/* Hero Section with parallax */}
      <section ref={heroRef} className="pt-32 pb-24 px-6 hero-gradient relative">
        <div 
          className="max-w-4xl mx-auto text-center relative z-10"
          style={{ transform: `translateY(${parallaxY * 0.15}px)` }}
        >
          <div className="badge mb-8 fade-in hover:scale-105 transition-transform duration-300 cursor-default">
            <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
            Available for Linux, Windows & macOS
          </div>

          <h1 className="text-6xl md:text-8xl font-bold tracking-tight mb-8 fade-in-delay-1">
            Your AI workspace.
            <br />
            <span className="text-gradient inline-block hover:scale-105 transition-transform duration-500">
              Private by design.
            </span>
          </h1>

          <p className="text-xl md:text-2xl text-gray-300 max-w-3xl mx-auto mb-12 leading-relaxed fade-in-delay-2 font-light">
            Professional desktop application with local-first architecture. 
            No cloud dependencies, complete data sovereignty.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-5 fade-in-delay-3">
            <Link href="#download" className="btn btn-primary group">
              Download Moufida
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link href="#features" className="btn btn-secondary group">
              <Sparkles className="w-4 h-4 group-hover:rotate-12 transition-transform" />
              Learn more
            </Link>
          </div>
        </div>

        {/* Floating elements - simpler */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div 
            className="absolute top-1/4 left-10 w-16 h-16 rounded-2xl bg-purple-500/[0.06] backdrop-blur-sm border border-purple-400/10 float-animation"
            style={{ animationDelay: '0s' }}
          />
          <div 
            className="absolute top-1/3 right-16 w-14 h-14 rounded-full bg-violet-500/[0.06] backdrop-blur-sm border border-violet-400/10 float-animation"
            style={{ animationDelay: '0.5s' }}
          />
        </div>
      </section>

      {/* Features Section with enhanced cards */}
      <section id="features" className="py-24 px-6 section-gradient relative">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-20">
            <h2 className="text-4xl md:text-6xl font-bold mb-6">
              Built for professionals
            </h2>
            <p className="text-xl text-gray-300 font-light">
              Security and performance without compromise
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="card install-card fade-in group cursor-default">
              <div className="icon-box mb-6">
                <Shield className="w-6 h-6 text-purple-400" />
              </div>
              <h3 className="text-2xl font-semibold mb-4 group-hover:text-purple-300 transition-colors">
                Local-First Privacy
              </h3>
              <p className="text-gray-300 leading-relaxed">
                Your data never leaves your machine. Zero cloud dependencies, complete control over your information.
              </p>
            </div>

            <div className="card install-card fade-in-delay-1 group cursor-default">
              <div className="icon-box mb-6">
                <Zap className="w-6 h-6 text-purple-400" />
              </div>
              <h3 className="text-2xl font-semibold mb-4 group-hover:text-purple-300 transition-colors">
                Enterprise Performance
              </h3>
              <p className="text-gray-300 leading-relaxed">
                Sub-100ms response times. Optimized for real-time workflows with minimal resource usage.
              </p>
            </div>

            <div className="card install-card fade-in-delay-2 group cursor-default">
              <div className="icon-box mb-6">
                <Sparkles className="w-6 h-6 text-purple-400" />
              </div>
              <h3 className="text-2xl font-semibold mb-4 group-hover:text-purple-300 transition-colors">
                Production Ready
              </h3>
              <p className="text-gray-300 leading-relaxed">
                Battle-tested security. Built for teams that demand reliability and uptime.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Download Section with interactive cards */}
      <section id="download" className="py-24 px-6 relative">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-20">
            <h2 className="text-4xl md:text-6xl font-bold mb-6">
              Download Moufida
            </h2>
            <p className="text-xl text-gray-300 font-light">
              Choose your platform and get started in seconds
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 mb-10">
            <a
              href={process.env.NEXT_PUBLIC_DOWNLOAD_LINUX_URL || "/installers/copp-linux.AppImage"}
              className="card install-card group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-purple-600/0 to-purple-600/0 group-hover:from-purple-600/10 group-hover:to-transparent transition-all duration-500" />
              <div className="relative">
                <div className="mb-6 inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/10 to-purple-600/5 border border-purple-400/20 group-hover:scale-110 group-hover:border-purple-400/40 transition-all duration-300 group-hover:shadow-lg group-hover:shadow-purple-500/20">
                  <FaLinux className="w-10 h-10 text-purple-400 group-hover:text-purple-300 transition-colors" />
                </div>
                <h3 className="text-3xl font-semibold mb-3 group-hover:text-purple-300 transition-colors">Linux</h3>
                <p className="text-sm text-gray-400 mb-8 font-medium">
                  AppImage • Ubuntu 20.04+
                </p>
                <div className="flex items-center gap-3 text-purple-400 font-semibold group-hover:gap-4 transition-all">
                  <Download className="w-5 h-5" />
                  <span>Download</span>
                </div>
              </div>
            </a>

            <a
              href={process.env.NEXT_PUBLIC_DOWNLOAD_WINDOWS_URL || "/installers/copp-windows.msi"}
              className="card install-card group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-purple-600/0 to-purple-600/0 group-hover:from-purple-600/10 group-hover:to-transparent transition-all duration-500" />
              <div className="relative">
                <div className="mb-6 inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/10 to-purple-600/5 border border-purple-400/20 group-hover:scale-110 group-hover:border-purple-400/40 transition-all duration-300 group-hover:shadow-lg group-hover:shadow-purple-500/20">
                  <FaWindows className="w-9 h-9 text-purple-400 group-hover:text-purple-300 transition-colors" />
                </div>
                <h3 className="text-3xl font-semibold mb-3 group-hover:text-purple-300 transition-colors">Windows</h3>
                <p className="text-sm text-gray-400 mb-8 font-medium">
                  MSI Installer • Windows 10+
                </p>
                <div className="flex items-center gap-3 text-purple-400 font-semibold group-hover:gap-4 transition-all">
                  <Download className="w-5 h-5" />
                  <span>Download</span>
                </div>
              </div>
            </a>

            <a
              href={process.env.NEXT_PUBLIC_DOWNLOAD_MACOS_URL || "/installers/copp-macos.dmg"}
              className="card install-card group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-purple-600/0 to-purple-600/0 group-hover:from-purple-600/10 group-hover:to-transparent transition-all duration-500" />
              <div className="relative">
                <div className="mb-6 inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/10 to-purple-600/5 border border-purple-400/20 group-hover:scale-110 group-hover:border-purple-400/40 transition-all duration-300 group-hover:shadow-lg group-hover:shadow-purple-500/20">
                  <FaApple className="w-10 h-10 text-purple-400 group-hover:text-purple-300 transition-colors" />
                </div>
                <h3 className="text-3xl font-semibold mb-3 group-hover:text-purple-300 transition-colors">macOS</h3>
                <p className="text-sm text-gray-400 mb-8 font-medium">
                  DMG • macOS 11+
                </p>
                <div className="flex items-center gap-3 text-purple-400 font-semibold group-hover:gap-4 transition-all">
                  <Download className="w-5 h-5" />
                  <span>Download</span>
                </div>
              </div>
            </a>
          </div>

          <div className="text-center">
            <p className="text-sm text-gray-400 font-medium">
              All downloads are signed and verified • Open source • No telemetry
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-6 section-gradient">
        <div className="max-w-3xl mx-auto text-center">
          <div className="card install-card hover:scale-[1.02] transition-transform duration-500">
            <h2 className="text-4xl md:text-5xl font-bold mb-6">
              Ready to get started?
            </h2>
            <p className="text-xl text-gray-300 mb-10 font-light leading-relaxed">
              Join professionals who trust Moufida for secure, local-first AI workflows.
            </p>
            <Link href="#download" className="btn btn-primary text-lg group inline-flex">
              Download now
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer - Enhanced */}
      <footer className="relative border-t border-white/[0.08] py-20 px-6 overflow-hidden"
        style={{
          background: "linear-gradient(to bottom, rgba(8, 9, 13, 0.6), rgba(8, 9, 13, 0.9))",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)"
        }}
      >
        {/* Footer gradient accents */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-purple-600/[0.03] rounded-full blur-[120px]" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-violet-600/[0.02] rounded-full blur-[100px]" />
        </div>

        <div className="max-w-7xl mx-auto relative z-10">
          {/* Top section with logo and description */}
          <div className="flex flex-col lg:flex-row gap-16 pb-16 border-b border-white/[0.06]">
            <div className="flex-1 max-w-md">
              <h3 className="text-3xl font-bold mb-4 bg-gradient-to-r from-white to-purple-200 bg-clip-text text-transparent">
                Moufida
              </h3>
              <p className="text-gray-400 leading-relaxed mb-6">
                Professional desktop AI workspace with local-first architecture. Built for teams that demand security, privacy, and performance.
              </p>
              <div className="flex items-center gap-4">
                <a 
                  href="https://twitter.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-gray-400 hover:text-white hover:border-purple-400/30 hover:bg-purple-500/10 transition-all duration-300 hover:scale-110 hover:shadow-lg hover:shadow-purple-500/20"
                >
                  <Twitter className="w-4 h-4" />
                </a>
                <a 
                  href="https://github.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-gray-400 hover:text-white hover:border-purple-400/30 hover:bg-purple-500/10 transition-all duration-300 hover:scale-110 hover:shadow-lg hover:shadow-purple-500/20"
                >
                  <Github className="w-4 h-4" />
                </a>
                <a 
                  href="https://linkedin.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-gray-400 hover:text-white hover:border-purple-400/30 hover:bg-purple-500/10 transition-all duration-300 hover:scale-110 hover:shadow-lg hover:shadow-purple-500/20"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a 
                  href="mailto:hello@copp.ai" 
                  className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-gray-400 hover:text-white hover:border-purple-400/30 hover:bg-purple-500/10 transition-all duration-300 hover:scale-110 hover:shadow-lg hover:shadow-purple-500/20"
                >
                  <Mail className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Links columns */}
            <div className="flex-1 grid grid-cols-2 md:grid-cols-3 gap-12">
              <div>
                <h4 className="text-sm font-semibold text-white mb-4 tracking-wide uppercase">Product</h4>
                <ul className="space-y-3">
                  <li>
                    <a href="#features" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Features
                    </a>
                  </li>
                  <li>
                    <a href="#download" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Download
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Documentation
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Changelog
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-white mb-4 tracking-wide uppercase">Resources</h4>
                <ul className="space-y-3">
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      API Reference
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Community
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Support
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Status
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-white mb-4 tracking-wide uppercase">Company</h4>
                <ul className="space-y-3">
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      About
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Blog
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Careers
                    </a>
                  </li>
                  <li>
                    <a href="#" className="text-gray-400 hover:text-white transition-colors duration-300 text-sm hover:translate-x-1 inline-block">
                      Contact
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Bottom section */}
          <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex flex-col md:flex-row items-center gap-6 text-sm text-gray-400">
              <p>© 2026 Moufida. All rights reserved.</p>
              <div className="flex items-center gap-6">
                <a href="#" className="hover:text-white transition-colors duration-300">
                  Privacy Policy
                </a>
                <a href="#" className="hover:text-white transition-colors duration-300">
                  Terms of Service
                </a>
                <a href="#" className="hover:text-white transition-colors duration-300">
                  Security
                </a>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
              <span>All systems operational</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
