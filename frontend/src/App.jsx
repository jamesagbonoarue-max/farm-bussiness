import React, { useEffect, useMemo, useState } from "react";

const API_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000/api" : "https://farm-bussiness.onrender.com/api")
).replace(/\/$/, "");

async function fetchInitialData(url) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45000);
  try {
    return await fetch(url, { signal: controller.signal });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("The farm service is taking too long to respond. Please refresh in a moment.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const livestockTypes = [
  { value: "cow", label: "Cow" },
  { value: "goat", label: "Goat" },
  { value: "sheep", label: "Sheep" },
  { value: "chicken", label: "Chicken" },
  { value: "turkey", label: "Turkey" },
  { value: "pig", label: "Pig" },
];
const categories = ["All stock", "Cattle", "Poultry", "Sheep & Goats", "Pigs"];

function formatLivestock(item) {
  const type = String(item.type || "").toLowerCase();
  const category =
    type === "cow" ? "Cattle" :
    type === "chicken" || type === "turkey" ? "Poultry" :
    type === "sheep" || type === "goat" ? "Sheep & Goats" :
    type === "pig" ? "Pigs" :
    "Livestock";
  return {
    id: item._id,
    name: item.name,
    type: category,
    rawType: type,
    detail: item.weight ? `${item.weight} kg` : category,
    weight: item.weight,
    description: item.description || "",
    price: Number(item.price),
    unit: "each",
    image: item.image,
    imageAlt: item.name,
    badge: item.available ? "Available now" : "Unavailable",
    available: item.available,
  };
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatFileSize(size) {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;
}

async function optimizeImageForUpload(file) {
  const maxInputSize = 20 * 1024 * 1024;
  const maxOutputSize = 7 * 1024 * 1024;
  if (file.size > maxInputSize) {
    throw new Error("Choose an image smaller than 20 MB.");
  }
  if (typeof createImageBitmap !== "function") {
    if (file.size <= maxOutputSize) return file;
    throw new Error("This browser cannot optimize large images. Choose an image under 7 MB.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("The selected image could not be opened. Try a JPG, PNG, or WebP file.");
  }

  try {
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    if (file.size <= 1024 * 1024 && scale === 1) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the image for upload.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let outputType = "image/webp";
    let makeBlob = (quality) => new Promise((resolve) => {
      canvas.toBlob(resolve, outputType, quality);
    });
    let blob = await makeBlob(0.82);
    if (!blob || blob.type !== outputType) {
      outputType = "image/jpeg";
      makeBlob = (quality) => new Promise((resolve) => {
        canvas.toBlob(resolve, outputType, quality);
      });
      blob = await makeBlob(0.82);
    }
    if (!blob) throw new Error("Could not prepare the image for upload.");

    for (const quality of [0.72, 0.58]) {
      if (blob.size <= maxOutputSize) break;
      blob = await makeBlob(quality);
      if (!blob) throw new Error("Could not prepare the image for upload.");
    }
    if (blob.size > maxOutputSize) {
      throw new Error("Image is still too large after optimization. Choose a smaller photo.");
    }

    const extension = outputType === "image/webp" ? "webp" : "jpg";
    const name = `${file.name.replace(/\.[^.]+$/, "") || "livestock"}.${extension}`;
    return new File([blob], name, { type: outputType, lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}

function formatOrderDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "Date unavailable";
}

function formatOrderStatus(status) {
  const labels = {
    pending: "Pending",
    confirmed: "Approved",
    completed: "Completed",
    cancelled: "Cancelled",
  };
  return labels[status] || "Status unavailable";
}

function buildWhatsAppUrl(phone, message) {
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15) return null;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

function getCustomerWhatsAppUrl(phone, orderCode) {
  return buildWhatsAppUrl(phone, `Hello, I am contacting you about order ${orderCode}.`);
}

function getFarmWhatsAppUrl(phone, orderCode) {
  return buildWhatsAppUrl(phone, `Hello, I would like to follow up on order ${orderCode}.`);
}

function getApiErrorMessage(result, fallback) {
  if (typeof result?.message === "string" && result.message.trim()) {
    return result.message;
  }

  const errors = result?.ERROR ?? result?.errors ?? result?.error;
  if (typeof errors === "string" && errors.trim()) {
    return errors;
  }
  if (Array.isArray(errors)) {
    const messages = errors
      .map((error) => {
        if (typeof error === "string") return error;
        if (error && typeof error === "object") {
          if (typeof error.msg === "string") return error.msg;
          if (typeof error.message === "string") return error.message;
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length) return messages.join(", ");
  }

  return fallback;
}

async function readApiResponse(response) {
  let result = {};
  try {
    result = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`The server returned an unreadable response (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    throw new Error(getApiErrorMessage(result, `The request failed (HTTP ${response.status}).`));
  }
  return result;
}

function Icon({ name, size = 20 }) {
  const paths = {
    bag: (
      <>
        <path d="M5 8h14l1 13H4L5 8Z" />
        <path d="M9 8a3 3 0 0 1 6 0" />
      </>
    ),
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    inventory: (
      <>
        <path d="m3 7 9-4 9 4-9 4-9-4Z" />
        <path d="M3 7v10l9 4 9-4V7M12 11v10" />
      </>
    ),
    leaf: (
      <>
        <path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z" />
        <path d="M4 21c3-5 7-8 12-11" />
      </>
    ),
    orders: (
      <>
        <path d="M8 4h8l4 4v13H4V4h4Z" />
        <path d="M8 4v5h8V4M8 13h8m-8 4h6" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9" r="1.5" />
        <path d="m21 15-5-5L5 20" />
      </>
    ),
    settings: (
      <>
        <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
        <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 1.8Z" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 21a7 7 0 0 1 14 0" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("herd-hollow-user") || "null");
  } catch {
    return null;
  }
}

function resolvePage(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/admin") return "admin";
  if (path === "/account") return "account";
  return "home";
}

function App() {
  const [activeCategory, setActiveCategory] = useState("All stock");
  const [cart, setCart] = useState([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authPending, setAuthPending] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [user, setUser] = useState(readStoredUser);
  const [currentPage, setCurrentPage] = useState(() =>
    resolvePage(window.location.pathname),
  );
  const [adminError, setAdminError] = useState("");
  const [adminPending, setAdminPending] = useState(false);
  const [adminAuthMode, setAdminAuthMode] = useState("login");
  const [adminResetEmail, setAdminResetEmail] = useState("");
  const [adminSection, setAdminSection] = useState("orders");
  const [adminOrders, setAdminOrders] = useState([]);
  const [adminOrdersPageInfo, setAdminOrdersPageInfo] = useState(null);
  const [adminOrdersLoading, setAdminOrdersLoading] = useState(false);
  const [adminOrdersLoadingMore, setAdminOrdersLoadingMore] = useState(false);
  const [adminOrdersError, setAdminOrdersError] = useState("");
  const [adminOrdersNotice, setAdminOrdersNotice] = useState("");
  const [adminOrdersRefresh, setAdminOrdersRefresh] = useState(0);
  const [adminOrderSearchInput, setAdminOrderSearchInput] = useState("");
  const [adminOrderSearch, setAdminOrderSearch] = useState("");
  const [adminOrderStatus, setAdminOrderStatus] = useState("");
  const [adminOrderActionId, setAdminOrderActionId] = useState("");
  const [farmSettings, setFarmSettings] = useState(null);
  const [farmSettingsLoading, setFarmSettingsLoading] = useState(false);
  const [farmSettingsSaving, setFarmSettingsSaving] = useState(false);
  const [farmSettingsError, setFarmSettingsError] = useState("");
  const [farmSettingsNotice, setFarmSettingsNotice] = useState("");
  const [publicSettings, setPublicSettings] = useState({
    whatsappNumber: "",
    bankAccount: "",
    accountName: "",
    bankName: "",
    deliveryFee: 0,
  });
  const [publicSettingsError, setPublicSettingsError] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [orderConfirmation, setOrderConfirmation] = useState(null);
  const [myOrders, setMyOrders] = useState([]);
  const [myOrdersPageInfo, setMyOrdersPageInfo] = useState(null);
  const [myOrdersLoading, setMyOrdersLoading] = useState(false);
  const [myOrdersLoadingMore, setMyOrdersLoadingMore] = useState(false);
  const [myOrdersError, setMyOrdersError] = useState("");
  const [myOrdersRefresh, setMyOrdersRefresh] = useState(0);
  const [stockItems, setStockItems] = useState([]);
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState("");
  const [stockSearch, setStockSearch] = useState("");
  const [stockSearchInput, setStockSearchInput] = useState("");
  const [selectedAnimal, setSelectedAnimal] = useState(null);
  const [detailError, setDetailError] = useState("");
  const [adminStock, setAdminStock] = useState([]);
  const [adminStockLoading, setAdminStockLoading] = useState(false);
  const [adminStockError, setAdminStockError] = useState("");
  const [adminFormError, setAdminFormError] = useState("");
  const [adminNotice, setAdminNotice] = useState("");
  const [adminSaving, setAdminSaving] = useState(false);
  const [editingAnimal, setEditingAnimal] = useState(null);
  const [adminImageName, setAdminImageName] = useState("");

  useEffect(() => {
    function syncPage() {
      setCurrentPage(resolvePage(window.location.pathname));
    }
    window.addEventListener("popstate", syncPage);
    return () => window.removeEventListener("popstate", syncPage);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadPublicSettings() {
      try {
        const response = await fetchInitialData(`${API_URL}/settings/public`);
        const result = await readApiResponse(response);
        if (!result.settings || typeof result.settings !== "object") {
          throw new Error("The server returned invalid farm settings.");
        }
        if (active) setPublicSettings((settings) => ({ ...settings, ...result.settings }));
      } catch (error) {
        if (active) {
          setPublicSettingsError(error instanceof TypeError ? "Farm payment settings are unavailable." : error.message);
        }
      }
    }

    loadPublicSettings();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user && currentPage === "account") {
      window.history.replaceState(null, "", "/");
      setCurrentPage("home");
      setAuthMode("login");
      setAuthOpen(true);
    } else if (user?.role === "admin" && currentPage !== "admin") {
      window.history.replaceState(null, "", "/admin");
      setCurrentPage("admin");
    } else if (user?.role === "user" && currentPage !== "account") {
      window.history.replaceState(null, "", "/account");
      setCurrentPage("account");
    }
  }, [currentPage, user]);

  useEffect(() => {
    if (currentPage !== "account" || !user || user.role === "admin") return undefined;
    let active = true;

    async function loadMyOrders() {
      setMyOrdersLoading(true);
      setMyOrdersError("");
      try {
        const query = new URLSearchParams({ limit: "20" });
        const response = await fetch(`${API_URL}/orders/mine?${query}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
        });
        const result = await readApiResponse(response);
        if (!Array.isArray(result.items) || !result.pageInfo) {
          throw new Error("The server returned an invalid order history.");
        }
        if (active) {
          setMyOrders((orders) => {
            const mergedOrders = new Map(orders.map((order) => [order._id, order]));
            result.items.forEach((order) => mergedOrders.set(order._id, order));
            return [...mergedOrders.values()].sort(
              (first, second) => new Date(second.createdAt) - new Date(first.createdAt),
            );
          });
          setMyOrdersPageInfo(result.pageInfo);
        }
      } catch (error) {
        if (active) {
          setMyOrdersError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
        }
      } finally {
        if (active) setMyOrdersLoading(false);
      }
    }

    loadMyOrders();
    return () => { active = false; };
  }, [currentPage, user, myOrdersRefresh]);

  useEffect(() => {
    if (currentPage !== "admin" || user?.role !== "admin" || adminSection !== "orders") {
      return undefined;
    }
    let active = true;

    async function loadAdminOrders() {
      setAdminOrders([]);
      setAdminOrdersPageInfo(null);
      setAdminOrdersLoading(true);
      setAdminOrdersError("");
      const query = new URLSearchParams({ limit: "20" });
      if (adminOrderStatus) query.set("status", adminOrderStatus);
      if (adminOrderSearch) query.set("search", adminOrderSearch);

      try {
        const response = await fetch(`${API_URL}/orders/admin?${query}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
        });
        const result = await readApiResponse(response);
        if (!Array.isArray(result.items) || !result.pageInfo) {
          throw new Error("The server returned an invalid order list.");
        }
        if (active) {
          setAdminOrders(result.items);
          setAdminOrdersPageInfo(result.pageInfo);
        }
      } catch (error) {
        if (active) {
          setAdminOrdersError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
        }
      } finally {
        if (active) setAdminOrdersLoading(false);
      }
    }

    loadAdminOrders();
    return () => { active = false; };
  }, [
    currentPage,
    user,
    adminSection,
    adminOrderStatus,
    adminOrderSearch,
    adminOrdersRefresh,
  ]);

  useEffect(() => {
    if (currentPage !== "admin" || user?.role !== "admin" || adminSection !== "settings") {
      return undefined;
    }
    let active = true;

    async function loadFarmSettings() {
      setFarmSettingsLoading(true);
      setFarmSettingsError("");
      try {
        const response = await fetch(`${API_URL}/settings/get`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
        });
        const result = await readApiResponse(response);
        if (!result.settings || typeof result.settings !== "object" || Array.isArray(result.settings)) {
          throw new Error("The server returned invalid farm settings.");
        }
        if (active) {
          setFarmSettings({
            whatsappNumber: "",
            bankAccount: "",
            accountName: "",
            bankName: "",
            deliveryFee: 0,
            ...result.settings,
          });
        }
      } catch (error) {
        if (active) setFarmSettingsError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
      } finally {
        if (active) setFarmSettingsLoading(false);
      }
    }

    loadFarmSettings();
    return () => { active = false; };
  }, [currentPage, user, adminSection]);

  useEffect(() => {
    if (!["home", "account"].includes(currentPage) || user?.role === "admin") return undefined;
    let active = true;

    async function loadStock() {
      setStockLoading(true);
      setStockError("");
      try {
        const query = new URLSearchParams({ limit: "100", search: stockSearch });
        const response = await fetchInitialData(`${API_URL}/livestock?${query}`);
        const result = await readApiResponse(response);
        if (active) setStockItems(result.items.map(formatLivestock));
      } catch (error) {
        if (active) setStockError(error.message);
      } finally {
        if (active) setStockLoading(false);
      }
    }

    loadStock();
    return () => { active = false; };
  }, [currentPage, stockSearch, user]);

  useEffect(() => {
    if (currentPage !== "admin" || user?.role !== "admin" || adminSection !== "inventory") return undefined;
    let active = true;

    async function loadAdminStock() {
      setAdminStockLoading(true);
      setAdminStockError("");
      try {
        const query = new URLSearchParams({ limit: "100" });
        const response = await fetch(`${API_URL}/livestock/manage?${query}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
        });
        const result = await readApiResponse(response);
        if (active) setAdminStock(result.items.map(formatLivestock));
      } catch (error) {
        if (active) setAdminStockError(error.message);
      } finally {
        if (active) setAdminStockLoading(false);
      }
    }

    loadAdminStock();
    return () => { active = false; };
  }, [currentPage, user, adminSection]);

  useEffect(() => {
    const sections = document.querySelectorAll(".reveal");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion || !("IntersectionObserver" in window)) {
      sections.forEach((section) => section.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -28px 0px" },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [currentPage]);

  function navigateTo(path) {
    window.history.pushState(null, "", path);
    setCurrentPage(resolvePage(path));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const filteredLivestock = useMemo(
    () => stockItems.filter((animal) => activeCategory === "All stock" || animal.type === activeCategory),
    [activeCategory, stockItems],
  );
  const featuredLivestock = stockItems.slice(0, 2);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);

  function addToCart(animal) {
    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === animal.id);
      if (existing) {
        return currentCart.map((item) =>
          item.id === animal.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...currentCart, { ...animal, quantity: 1 }];
    });
    setCartOpen(true);
  }

  function orderFeaturedLivestock(animal) {
    if (user?.role !== "user") {
      setAuthMode("login");
      setAuthError("");
      setAuthNotice("");
      setAuthOpen(true);
      return;
    }

    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === animal.id);
      return existing
        ? currentCart.map((item) =>
            item.id === animal.id ? { ...item, quantity: item.quantity + 1 } : item,
          )
        : [...currentCart, { ...animal, quantity: 1 }];
    });
    setCartOpen(false);
    setOrderConfirmation(null);
    setCheckoutError("");
    setCheckoutOpen(true);
  }

  function updateQuantity(id, amount) {
    setCart((currentCart) =>
      currentCart
        .map((item) => (item.id === id ? { ...item, quantity: item.quantity + amount } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  function submitStockSearch(event) {
    event.preventDefault();
    setStockSearch(stockSearchInput.trim());
  }

  function selectAdminImage(event) {
    event.stopPropagation();
    const file = event.target.files?.[0];
    if (file && file.size > 20 * 1024 * 1024) {
      event.target.value = "";
      setAdminImageName("");
      setAdminFormError("Choose an image smaller than 20 MB.");
      return;
    }
    setAdminFormError("");
    setAdminNotice("");
    setAdminImageName(file ? `${file.name} · ${formatFileSize(file.size)}` : "");
  }

  async function openLivestockDetails(id) {
    setDetailError("");
    try {
      const response = await fetch(`${API_URL}/livestock/${id}`);
      const result = await readApiResponse(response);
      setSelectedAnimal(formatLivestock(result.user));
    } catch (error) {
      setDetailError(error.message);
    }
  }

  async function submitAdminLivestock(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setAdminSaving(true);
    setAdminFormError("");
    setAdminNotice("");

    try {
      const itemId = editingAnimal?.id;
      const selectedImage = formData.get("image");
      if (selectedImage instanceof File && selectedImage.size > 0) {
        const optimizedImage = await optimizeImageForUpload(selectedImage);
        formData.set("image", optimizedImage, optimizedImage.name);
        setAdminImageName(`${optimizedImage.name} · ${formatFileSize(optimizedImage.size)}`);
      }

      const response = await fetch(`${API_URL}/livestock${itemId ? `/${itemId}` : ""}`, {
        method: itemId ? "PUT" : "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
        body: formData,
      });
      const savedItem = await readApiResponse(response);
      if (!savedItem?._id) throw new Error("The server did not return the saved livestock listing.");
      const formattedItem = formatLivestock(savedItem);
      setAdminStock((items) =>
        itemId
          ? items.map((item) => item.id === itemId ? formattedItem : item)
          : [formattedItem, ...items],
      );
      setEditingAnimal(null);
      setAdminImageName("");
      setAdminNotice(itemId ? "Livestock listing updated." : "Livestock added to your inventory.");
      form.reset();
    } catch (error) {
      setAdminFormError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    } finally {
      setAdminSaving(false);
    }
  }

  async function deleteAdminLivestock(animal) {
    if (!window.confirm(`Delete "${animal.name}" from the inventory?`)) return;
    setAdminStockError("");
    setAdminNotice("");
    try {
      const response = await fetch(`${API_URL}/livestock/${animal.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
      });
      await readApiResponse(response);
      setAdminStock((items) => items.filter((item) => item.id !== animal.id));
      setAdminNotice("Livestock listing deleted.");
      if (editingAnimal?.id === animal.id) setEditingAnimal(null);
    } catch (error) {
      setAdminStockError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    }
  }

  async function submitOrder(event) {
    event.preventDefault();
    if (user?.role !== "user") {
      setCheckoutError("Only customer accounts can place orders.");
      return;
    }
    setCheckoutPending(true);
    setCheckoutError("");
    try {
      const formData = new FormData(event.currentTarget);
      const response = await fetch(`${API_URL}/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          items: cart.map((item) => ({ livestockId: item.id, quantity: item.quantity })),
          phone: formData.get("phone"),
          deliveryAddress: formData.get("deliveryAddress"),
          notes: formData.get("notes"),
        }),
      });
      const result = await readApiResponse(response);
      if (!result.order?._id || !result.order.orderCode || !result.whatsappUrl) {
        throw new Error("The server did not return the saved order and farm contact link.");
      }
      setMyOrders((orders) => [result.order, ...orders.filter((order) => order._id !== result.order._id)]);
      setOrderConfirmation({
        order: result.order,
        orderCode: result.order.orderCode,
        whatsappUrl: result.whatsappUrl,
      });
      setCart([]);
    } catch (error) {
      setCheckoutError(error instanceof TypeError ? "Could not reach the farm server. Please try again." : error.message);
    } finally {
      setCheckoutPending(false);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    if (typeof payload.email === "string") payload.email = payload.email.trim();
    const isRegister = authMode === "register";

    try {
      const response = await fetch(`${API_URL}/auth/${isRegister ? "create" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await readApiResponse(response);

      if (isRegister) {
        if (result.success !== true || result.data?.role !== "user") {
          throw new Error("The server did not confirm customer account creation.");
        }
        setAuthMode("login");
        setAuthError("");
        setAuthNotice("Your account is ready. Sign in to continue.");
        form.reset();
        return;
      }

      if (
        typeof result.token !== "string" ||
        !result.id ||
        typeof result.name !== "string" ||
        typeof result.email !== "string" ||
        result.role !== "user"
      ) {
        throw new Error("This response is not a valid customer session. Use the correct sign-in page for your account.");
      }

      const account = {
        id: result.id,
        name: result.name,
        email: result.email,
        role: result.role,
      };
      localStorage.setItem("herd-hollow-token", result.token);
      localStorage.setItem("herd-hollow-user", JSON.stringify(account));
      setUser(account);
      setAuthOpen(false);
      setAuthError("");
      navigateTo("/account");
    } catch (error) {
      setAuthError(
        error instanceof TypeError
          ? "Could not reach the farm server. Please try again in a moment."
          : error.message,
      );
    }
  }

  async function submitAdminAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    if (typeof payload.email === "string") payload.email = payload.email.trim();
    setAdminPending(true);
    setAdminError("");

    try {
      const response = await fetch(`${API_URL}/auth/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await readApiResponse(response);
      if (
        typeof result.token !== "string" ||
        !result.id ||
        typeof result.name !== "string" ||
        typeof result.email !== "string" ||
        result.role !== "admin"
      ) {
        throw new Error("The server did not return a valid administrator session.");
      }

      const account = {
        id: result.id,
        name: result.name,
        email: result.email,
        role: result.role,
      };
      localStorage.setItem("herd-hollow-token", result.token);
      localStorage.setItem("herd-hollow-user", JSON.stringify(account));
      setUser(account);
    } catch (error) {
      setAdminError(
        error instanceof TypeError
          ? "Could not reach the farm server. Please try again in a moment."
          : error.message,
      );
    } finally {
      setAdminPending(false);
    }
  }

  async function submitPasswordResetRequest(event, role) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const setPending = role === "admin" ? setAdminPending : setAuthPending;
    const setError = role === "admin" ? setAdminError : setAuthError;
    const setNotice = role === "admin" ? setAdminNotice : setAuthNotice;
    const setMode = role === "admin" ? setAdminAuthMode : setAuthMode;

    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/auth/password/forgot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await readApiResponse(response);

      if (role === "admin") setAdminResetEmail(email);
      else setResetEmail(email);
      setMode("reset");
      setNotice(result.message || "If an account matches those details, a reset code will be emailed shortly.");
    } catch (error) {
      setError(error instanceof TypeError ? "Could not reach the farm server. Please try again in a moment." : error.message);
    } finally {
      setPending(false);
    }
  }

  async function submitPasswordReset(event, role) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const setPending = role === "admin" ? setAdminPending : setAuthPending;
    const setError = role === "admin" ? setAdminError : setAuthError;
    const setNotice = role === "admin" ? setAdminNotice : setAuthNotice;
    const setMode = role === "admin" ? setAdminAuthMode : setAuthMode;
    const email = role === "admin" ? adminResetEmail : resetEmail;

    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/auth/password/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: formData.get("code"), password: formData.get("password") }),
      });
      const result = await readApiResponse(response);
      setMode("login");
      setNotice(result.message || "Your password has been reset. You can now sign in.");
    } catch (error) {
      setError(error instanceof TypeError ? "Could not reach the farm server. Please try again in a moment." : error.message);
    } finally {
      setPending(false);
    }
  }

  function signOut() {
    localStorage.removeItem("herd-hollow-token");
    localStorage.removeItem("herd-hollow-user");
    setUser(null);
    setMyOrders([]);
    setMyOrdersPageInfo(null);
    window.history.replaceState(null, "", "/");
    setCurrentPage("home");
  }

  async function loadMoreMyOrders() {
    const cursor = myOrdersPageInfo?.nextCursor;
    if (!cursor || myOrdersLoadingMore) return;

    setMyOrdersLoadingMore(true);
    setMyOrdersError("");
    try {
      const query = new URLSearchParams({ limit: "20", cursor });
      const response = await fetch(`${API_URL}/orders/mine?${query}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
      });
      const result = await readApiResponse(response);
      if (!Array.isArray(result.items) || !result.pageInfo) {
        throw new Error("The server returned an invalid order history.");
      }
      setMyOrders((orders) => [...orders, ...result.items]);
      setMyOrdersPageInfo(result.pageInfo);
    } catch (error) {
      setMyOrdersError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    } finally {
      setMyOrdersLoadingMore(false);
    }
  }

  async function loadMoreAdminOrders() {
    const cursor = adminOrdersPageInfo?.nextCursor;
    if (!cursor || adminOrdersLoadingMore) return;

    setAdminOrdersLoadingMore(true);
    setAdminOrdersError("");
    const query = new URLSearchParams({ limit: "20", cursor });
    if (adminOrderStatus) query.set("status", adminOrderStatus);
    if (adminOrderSearch) query.set("search", adminOrderSearch);

    try {
      const response = await fetch(`${API_URL}/orders/admin?${query}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}` },
      });
      const result = await readApiResponse(response);
      if (!Array.isArray(result.items) || !result.pageInfo) {
        throw new Error("The server returned an invalid order list.");
      }
      setAdminOrders((orders) => [...orders, ...result.items]);
      setAdminOrdersPageInfo(result.pageInfo);
    } catch (error) {
      setAdminOrdersError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    } finally {
      setAdminOrdersLoadingMore(false);
    }
  }

  async function updateAdminOrder(order, action) {
    const actions = {
      approve: {
        path: `/${order._id}/status`,
        body: { status: "confirmed" },
        notice: "Order approved.",
      },
      verifyPayment: {
        path: `/${order._id}/payment/verify`,
        body: { paymentReference: "" },
        notice: "Payment marked as verified.",
      },
      complete: {
        path: `/${order._id}/status`,
        body: { status: "completed" },
        notice: "Order marked complete.",
      },
      cancel: {
        path: `/${order._id}/cancel`,
        body: {},
        notice: "Order cancelled.",
      },
    };
    const selectedAction = actions[action];
    if (!selectedAction || adminOrderActionId) return;
    if (action === "cancel" && !window.confirm(`Cancel order ${order.orderCode}?`)) return;

    setAdminOrderActionId(order._id);
    setAdminOrdersError("");
    setAdminOrdersNotice("");
    try {
      const response = await fetch(`${API_URL}/orders/admin${selectedAction.path}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(selectedAction.body),
      });
      const result = await readApiResponse(response);
      if (!result.order) throw new Error("The server did not return the updated order.");
      setAdminOrdersNotice(selectedAction.notice);
      setAdminOrdersRefresh((value) => value + 1);
    } catch (error) {
      setAdminOrdersError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    } finally {
      setAdminOrderActionId("");
    }
  }

  function submitAdminOrderSearch(event) {
    event.preventDefault();
    setAdminOrderSearch(adminOrderSearchInput.trim());
  }

  async function submitAdminSettings(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const deliveryFee = Number(formData.get("deliveryFee"));
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      setFarmSettingsError("Delivery fee must be a non-negative number.");
      return;
    }

    const payload = {
      whatsappNumber: String(formData.get("whatsappNumber") || "").trim(),
      bankName: String(formData.get("bankName") || "").trim(),
      accountName: String(formData.get("accountName") || "").trim(),
      bankAccount: String(formData.get("bankAccount") || "").trim(),
      deliveryFee,
    };
    const settingsId = farmSettings?._id;
    setFarmSettingsSaving(true);
    setFarmSettingsError("");
    setFarmSettingsNotice("");
    try {
      const response = await fetch(
        `${API_URL}/settings/${settingsId ? `update/${settingsId}` : "create"}`,
        {
          method: settingsId ? "PUT" : "POST",
          headers: {
            Authorization: `Bearer ${localStorage.getItem("herd-hollow-token")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );
      const result = await readApiResponse(response);
      if (!result.settings || typeof result.settings !== "object") {
        throw new Error("The server did not return the saved farm settings.");
      }
      setFarmSettings(result.settings);
      setPublicSettings((settings) => ({ ...settings, ...payload }));
      setPublicSettingsError("");
      setFarmSettingsNotice("Farm settings saved and applied to new orders.");
    } catch (error) {
      setFarmSettingsError(error instanceof TypeError ? "Could not reach the farm server." : error.message);
    } finally {
      setFarmSettingsSaving(false);
    }
  }

  function checkout() {
    setCartOpen(false);
    if (user?.role === "admin") {
      navigateTo("/admin");
    } else if (user?.role !== "user") {
      setAuthMode("login");
      setAuthOpen(true);
    } else {
      setOrderConfirmation(null);
      setCheckoutError("");
      setCheckoutOpen(true);
    }
  }

  return (
    <>
      {!user && currentPage !== "admin" && (
        <>
      <div className="announcement">
        <span>Raised right. Delivered with care.</span>
        <span className="announcement-note">A better start for your farm</span>
      </div>
      <header className="site-header">
        <a className="brand" href={currentPage === "account" ? "/" : "#home"} aria-label="Summerlight Global Enterprises home">
          <span className="brand-mark"><Icon name="leaf" size={23} /></span>
          <span className="brand-name">Summerlight <small>Global Enterprises</small></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href={currentPage === "account" ? "/#our-stock" : "#our-stock"}><Icon name="inventory" size={16} /> Our stock</a>
          <a href={currentPage === "account" ? "/#our-story" : "#our-story"}><Icon name="leaf" size={16} /> Our story</a>
          {user?.role === "user" && <a href="/account#account-orders"><Icon name="orders" size={16} /> My orders</a>}
        </nav>
        <div className="header-actions">
          {user?.role === "admin" ? (
            <>
              <button className="account-button" onClick={() => navigateTo("/admin")}>Farm office</button>
              <button className="text-button header-signout" onClick={signOut}>Sign out</button>
            </>
          ) : user?.role === "user" ? (
            <>
            <button className="account-button" onClick={() => navigateTo("/account")} title="Open your account">
              <Icon name="user" size={16} />
              Hi, {user.name.split(" ")[0]} <span className="sign-out">· My account</span>
            </button>
              <button className="text-button header-signout" onClick={signOut}>Sign out</button>
            </>
          ) : (
            <button
              className="text-button"
              onClick={() => {
                setAuthMode("login");
                setAuthOpen(true);
              }}
            >
              Sign in
            </button>
          )}
          {user?.role !== "admin" && (
            <button className="cart-button" onClick={() => setCartOpen(true)} aria-label={`Open basket, ${cartCount} items`}>
              <Icon name="bag" />
              <span>Basket</span>
              <span className="cart-count">{cartCount}</span>
            </button>
          )}
        </div>
      </header>
        </>
      )}

      {currentPage === "admin" && user?.role === "user" ? (
        <section className="dashboard-route-loading" role="status">Opening your account dashboard…</section>
      ) : currentPage === "admin" ? (
        <div className="admin-shell">
          <header className={`admin-topbar ${user?.role === "admin" ? "admin-topbar-dashboard" : ""}`}>
            <a className="brand" href={user?.role === "admin" ? "/admin" : "/"} aria-label="Summerlight Global Enterprises farm office">
              <span className="brand-mark"><Icon name="leaf" size={23} /></span>
              <span className="brand-name">Summerlight <small>Global Enterprises</small></span>
            </a>
            {user?.role === "admin" ? (
              <nav className="admin-nav" aria-label="Farm office navigation">
                <button className={adminSection === "orders" ? "active" : ""} type="button" aria-current={adminSection === "orders" ? "page" : undefined} onClick={() => setAdminSection("orders")}><Icon name="orders" size={16} /> Orders & payments</button>
                <button className={adminSection === "inventory" ? "active" : ""} type="button" aria-current={adminSection === "inventory" ? "page" : undefined} onClick={() => setAdminSection("inventory")}><Icon name="inventory" size={16} /> Livestock</button>
                <button className={adminSection === "settings" ? "active" : ""} type="button" aria-current={adminSection === "settings" ? "page" : undefined} onClick={() => setAdminSection("settings")}><Icon name="settings" size={16} /> Settings</button>
                <button className="admin-nav-signout" type="button" onClick={signOut}>Sign out</button>
              </nav>
            ) : (
              <a className="admin-back-link" href="/">Storefront <Icon name="arrow" size={16} /></a>
            )}
          </header>
          <main className={`admin-layout ${user?.role === "admin" ? "admin-dashboard-layout" : ""}`}>
            {user?.role !== "admin" && <section className="admin-intro">
              <p className="eyebrow"><span className="eyebrow-line" /> Summerlight Global Enterprises · Farm office</p>
              <h1>{user?.role === "admin" ? <>Your farm,<br /><em>well in hand.</em></> : <>Good care<br />starts <em>behind the scenes.</em></>}</h1>
              <p>{user?.role === "admin" ? "Review customer orders, approve orders, manage livestock, and keep farm contact and delivery settings current." : "Administrator access for the people who keep the farm moving. Sign in to continue to your secure workspace."}</p>
              <div className="admin-image">
                <img
                  src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1100&q=85"
                  alt="Rolling farmland at golden hour"
                />
                <span>HERD & HOLLOW FARM OFFICE</span>
              </div>
            </section>}
            <section className={`admin-auth-card ${user?.role === "admin" ? "admin-dashboard-card" : ""}`} aria-labelledby="admin-title">
              {user?.role === "admin" ? (
                <>
                  <p className="eyebrow"><span className="eyebrow-line" /> Access confirmed</p>
                  <h2 id="admin-title">Welcome, {user.name}.</h2>
                  <p className="admin-form-copy">
                    {adminSection === "orders"
                      ? "Review customer orders and approve them directly from the list."
                      : adminSection === "settings"
                        ? "Update the contact and delivery information customers see when ordering."
                        : "Manage livestock listings in your farm inventory."}
                  </p>
                  <div className="admin-account-detail"><span>Signed in as</span><strong>{user.email}</strong></div>
                  {adminSection === "orders" ? (
                    <section className="admin-orders-section" aria-labelledby="admin-orders-title">
                      <div className="admin-orders-heading">
                        <div>
                          <p className="account-card-label">Customer activity</p>
                          <h3 id="admin-orders-title">Orders & payments</h3>
                        </div>
                        <button className="admin-edit-button" type="button" onClick={() => setAdminOrdersRefresh((value) => value + 1)} disabled={adminOrdersLoading}>
                          {adminOrdersLoading ? "Refreshing..." : "Refresh"}
                        </button>
                      </div>
                      <p className="admin-orders-instructions">All customer orders appear here automatically. Review payment yourself, click Mark paid, then approve the order. Search is optional.</p>
                      <form className="admin-order-filters" onSubmit={submitAdminOrderSearch}>
                        <input
                          type="search"
                          aria-label="Search order code or customer email"
                          placeholder="Order code or customer email"
                          maxLength="100"
                          value={adminOrderSearchInput}
                          onChange={(event) => setAdminOrderSearchInput(event.target.value)}
                        />
                        <select aria-label="Filter by order status" value={adminOrderStatus} onChange={(event) => setAdminOrderStatus(event.target.value)}>
                          <option value="">All statuses</option>
                          <option value="pending">Pending</option>
                          <option value="confirmed">Approved</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                        <button className="button button-dark" type="submit">Search</button>
                      </form>
                      {adminOrdersNotice && <p className="admin-notice" role="status">{adminOrdersNotice}</p>}
                      {adminOrdersError && <p className="admin-inventory-error" role="alert">{adminOrdersError}</p>}
                      {adminOrdersLoading && <p className="admin-inventory-message" role="status">Loading customer orders...</p>}
                      {!adminOrdersLoading && !adminOrdersError && adminOrders.length === 0 && (
                        <p className="admin-inventory-message">No orders match these filters.</p>
                      )}
                      <div className="admin-order-list">
                        {adminOrders.map((order) => {
                          const whatsappUrl = getCustomerWhatsAppUrl(order.customerPhone, order.orderCode);
                          const isActionPending = Boolean(adminOrderActionId);
                          return (
                            <article className="admin-order" key={order._id}>
                              <div className="admin-order-heading">
                                <div>
                                  <p className="account-order-code">{order.orderCode}</p>
                                  <time className="account-order-date" dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time>
                                </div>
                                <div className="account-order-badges">
                                  <span className={`order-status-badge order-status-${order.status}`}>{formatOrderStatus(order.status)}</span>
                                </div>
                              </div>
                              <div className="admin-order-customer">
                                <strong>{order.customerName}</strong>
                                <span>{order.customerEmail}</span>
                                <span>{order.customerPhone}</span>
                                {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noreferrer">Contact on WhatsApp</a>}
                              </div>
                              <ul className="account-order-items">
                                {order.items.map((item, index) => (
                                  <li key={`${order._id}-${item.livestock || item.name}-${index}`}>
                                    <span>{item.quantity} × {item.name} <small>{item.type}</small></span>
                                    <strong>{formatCurrency(item.lineTotal)}</strong>
                                  </li>
                                ))}
                              </ul>
                              <div className="admin-order-details">
                                <span>Delivery address <strong>{order.deliveryAddress}</strong></span>
                                {order.notes && <span>Customer note <strong>{order.notes}</strong></span>}
                              </div>
                              <div className="account-order-total">
                                <span>Subtotal {formatCurrency(order.subtotal)} · Delivery {formatCurrency(order.deliveryFee)}</span>
                                <strong>Total {formatCurrency(order.total)}</strong>
                              </div>
                              <div className="admin-order-actions">
                                {!order.isPaid && ["pending", "confirmed"].includes(order.status) && (
                                  <button className="admin-edit-button" type="button" onClick={() => updateAdminOrder(order, "verifyPayment")} disabled={isActionPending}>Mark paid</button>
                                )}
                                {order.isPaid && (
                                  <span className="order-status-badge order-status-confirmed">Paid</span>
                                )}
                                {order.status === "pending" && (
                                  <button className="admin-edit-button" type="button" onClick={() => updateAdminOrder(order, "approve")} disabled={isActionPending || !order.isPaid}>Approve order</button>
                                )}
                                {order.status === "confirmed" && (
                                  <button className="admin-edit-button" type="button" onClick={() => updateAdminOrder(order, "complete")} disabled={isActionPending}>Mark completed</button>
                                )}
                                {!order.isPaid && ["pending", "confirmed"].includes(order.status) && (
                                  <button className="admin-order-cancel" type="button" onClick={() => updateAdminOrder(order, "cancel")} disabled={isActionPending}>Cancel order</button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                      {adminOrdersPageInfo?.hasMore && (
                        <button className="button button-outline admin-order-load-more" type="button" onClick={loadMoreAdminOrders} disabled={adminOrdersLoadingMore}>
                          {adminOrdersLoadingMore ? "Loading..." : "Load more orders"}
                        </button>
                      )}
                    </section>
                  ) : adminSection === "settings" ? (
                    <section className="admin-settings-section" aria-labelledby="admin-settings-title">
                      <div className="admin-settings-heading">
                        <span className="admin-settings-icon"><Icon name="settings" size={20} /></span>
                        <div>
                          <p className="account-card-label">Farm information</p>
                          <h3 id="admin-settings-title">Store & payment settings</h3>
                        </div>
                      </div>
                      <p className="admin-settings-intro">Keep your customer contact, payment details, and delivery fee up to date. Changes apply to new orders.</p>
                      {farmSettingsLoading && <p className="admin-inventory-message" role="status">Loading farm settings...</p>}
                      {farmSettingsError && <p className="admin-inventory-error" role="alert">{farmSettingsError}</p>}
                      {farmSettings && !farmSettingsLoading && (
                        <form
                          key={farmSettings._id || "new-settings"}
                          className="admin-settings-form"
                          onSubmit={submitAdminSettings}
                          onChange={() => { setFarmSettingsError(""); setFarmSettingsNotice(""); }}
                        >
                          <div className="admin-settings-group">
                            <div className="admin-settings-group-heading">
                              <h4>Customer contact</h4>
                              <p>Customers use this number to confirm an order on WhatsApp.</p>
                            </div>
                            <label>
                              WhatsApp number
                              <input name="whatsappNumber" type="tel" autoComplete="tel" defaultValue={farmSettings.whatsappNumber} placeholder="+2348012345678" required />
                              <small>Enter the number with its international country code.</small>
                            </label>
                          </div>
                          <div className="admin-settings-group">
                            <div className="admin-settings-group-heading">
                              <h4>Payment & delivery</h4>
                              <p>These details are saved with every new customer order.</p>
                            </div>
                            <div className="admin-settings-fields">
                              <label>Bank name<input name="bankName" defaultValue={farmSettings.bankName} maxLength="100" placeholder="Your bank" /></label>
                              <label>Account name<input name="accountName" defaultValue={farmSettings.accountName} maxLength="100" placeholder="Name on the account" /></label>
                              <label className="admin-settings-full">Bank account number<input name="bankAccount" defaultValue={farmSettings.bankAccount} maxLength="64" placeholder="Account number" /></label>
                              <label>Delivery fee (₦)<input name="deliveryFee" type="number" min="0" max="1000000000" step="0.01" defaultValue={farmSettings.deliveryFee} required /></label>
                            </div>
                          </div>
                          <div className="admin-settings-callout">
                            <Icon name="leaf" size={18} />
                            <p><strong>Manual payment verification</strong><span>No online payment gateway is used. Check your account, then mark the order as paid from Orders & payments.</span></p>
                          </div>
                          {farmSettingsNotice && <p className="admin-notice" role="status">{farmSettingsNotice}</p>}
                          <button className="button button-dark admin-submit" type="submit" disabled={farmSettingsSaving}>
                            {farmSettingsSaving ? "Saving settings..." : "Save settings"}
                            <Icon name="arrow" size={18} />
                          </button>
                        </form>
                      )}
                    </section>
                  ) : (
                  <div className="admin-stock-manager">
                    <section className="admin-stock-form-section">
                      <h3>{editingAnimal ? "Edit livestock" : "Add livestock"}</h3>
                      <form
                        key={editingAnimal?.id || "new-livestock"}
                        className="admin-stock-form"
                        onSubmit={submitAdminLivestock}
                        onChange={() => { setAdminFormError(""); setAdminNotice(""); }}
                      >
                        <label>Name<input name="name" defaultValue={editingAnimal?.name || ""} required /></label>
                        <div className="admin-stock-fields">
                          <label>Type
                            <select name="type" defaultValue={editingAnimal?.rawType || "cow"} required>
                              {livestockTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                            </select>
                          </label>
                          <label>Price (₦)<input name="price" type="number" min="0" step="0.01" defaultValue={editingAnimal?.price ?? ""} required /></label>
                          <label>Weight (kg)<input name="weight" type="number" min="0" step="0.1" defaultValue={editingAnimal?.weight ?? ""} required /></label>
                          <label>Availability
                            <select name="available" defaultValue={editingAnimal?.available === false ? "false" : "true"}>
                              <option value="true">Available</option>
                              <option value="false">Unavailable</option>
                            </select>
                          </label>
                        </div>
                        <label>Description<textarea name="description" rows="3" defaultValue={editingAnimal?.description || ""} required /></label>
                        <label className="admin-upload-label">
                          Livestock photo
                          <span className="admin-upload-control">
                            <input
                              className="admin-upload-native"
                              name="image"
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              aria-label="Choose livestock photo"
                              onChange={selectAdminImage}
                              required={!editingAnimal}
                            />
                            <span className="admin-upload-button"><Icon name="image" size={17} /> Choose photo</span>
                            <span className="admin-upload-name">
                              {adminImageName || (editingAnimal ? "Current photo will be kept" : "JPG, PNG or WebP")}
                            </span>
                          </span>
                          <small>Large photos are resized before upload. Maximum original size: 20 MB.</small>
                        </label>
                        {editingAnimal && (
                          <div className="admin-current-image">
                            <img src={editingAnimal.image} alt={`Current photo of ${editingAnimal.name}`} />
                            <span>Current photo stays unless you choose a new one.</span>
                          </div>
                        )}
                        <p className="form-error" role="alert">{adminFormError}</p>
                        {adminNotice && <p className="admin-notice" role="status">{adminNotice}</p>}
                        <button className="button button-dark admin-submit" type="submit" disabled={adminSaving}>
                          {adminSaving ? "Optimizing & uploading..." : editingAnimal ? "Save changes" : "Add to inventory"}
                          <Icon name="arrow" size={18} />
                        </button>
                        {editingAnimal && <button className="admin-signout" type="button" onClick={() => { setEditingAnimal(null); setAdminImageName(""); }}>Cancel edit</button>}
                      </form>
                    </section>
                    <section className="admin-inventory-section">
                      <div className="admin-inventory-heading"><h3>Your inventory</h3><span>{adminStock.length} listings</span></div>
                      {adminStockLoading ? <p className="admin-inventory-message">Loading inventory…</p> : null}
                      {adminStockError && <p className="admin-inventory-error" role="alert">{adminStockError}</p>}
                      {!adminStockLoading && !adminStockError && adminStock.length === 0 && <p className="admin-inventory-message">No livestock listings yet. Add your first listing above.</p>}
                      <div className="admin-inventory-list">
                        {adminStock.map((animal) => (
                          <article className="admin-inventory-item" key={animal.id}>
                            <img src={animal.image} alt="" />
                            <div className="admin-inventory-copy">
                              <strong>{animal.name}</strong>
                              <span>{animal.rawType} · {formatCurrency(animal.price)} · {animal.available ? "Available" : "Unavailable"}</span>
                            </div>
                            <button type="button" className="admin-edit-button" onClick={() => { setEditingAnimal(animal); setAdminImageName(""); setAdminFormError(""); setAdminNotice(""); }}>Edit</button>
                            <button type="button" className="admin-delete-button" onClick={() => deleteAdminLivestock(animal)} aria-label={`Delete ${animal.name}`}>×</button>
                          </article>
                        ))}
                      </div>
                    </section>
                  </div>
                  )}
                </>
              ) : (
                <>
                  <p className="eyebrow"><span className="eyebrow-line" /> Staff access</p>
                  <h2 id="admin-title">{adminAuthMode === "login" ? "Administrator sign in" : adminAuthMode === "forgot" ? "Forgot your password?" : "Choose a new password"}</h2>
                  <p className="admin-form-copy">
                    {adminAuthMode === "login"
                      ? "Use your administrator credentials to access the farm office."
                      : adminAuthMode === "forgot"
                        ? "We’ll email a six-digit verification code to your administrator email."
                        : `Enter the six-digit code sent to ${adminResetEmail} and choose a new password.`}
                  </p>
                  {adminNotice && <p className="auth-notice" role="status">{adminNotice}</p>}
                  <form
                    key={adminAuthMode}
                    className="admin-form"
                    onSubmit={(event) => adminAuthMode === "login"
                      ? submitAdminAuth(event)
                      : adminAuthMode === "forgot"
                        ? submitPasswordResetRequest(event, "admin")
                        : submitPasswordReset(event, "admin")}
                    onChange={() => setAdminError("")}
                  >
                    {adminAuthMode === "reset" ? (
                      <>
                        <label>Six-digit code<input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" placeholder="000000" required /></label>
                        <label>New password<input name="password" type="password" autoComplete="new-password" minLength="6" placeholder="At least 6 characters" required /></label>
                      </>
                    ) : (
                      <>
                        <label>Email address<input name="email" type="email" autoComplete="username" defaultValue={adminAuthMode === "forgot" ? adminResetEmail : ""} placeholder="admin@yourfarm.com" required /></label>
                        {adminAuthMode === "login" && <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required /></label>}
                      </>
                    )}
                    <p className="form-error" role="alert">{adminError}</p>
                    <button className="button button-dark admin-submit" type="submit" disabled={adminPending}>
                      {adminPending
                        ? adminAuthMode === "login" ? "Signing in..." : adminAuthMode === "forgot" ? "Sending code..." : "Updating password..."
                        : adminAuthMode === "login" ? "Sign in to admin" : adminAuthMode === "forgot" ? "Email me a code" : "Reset password"}
                      <Icon name="arrow" size={18} />
                    </button>
                  </form>
                  {adminAuthMode === "login" ? (
                    <p className="auth-switch"><button type="button" onClick={() => { setAdminAuthMode("forgot"); setAdminError(""); setAdminNotice(""); }}>Forgot password?</button></p>
                  ) : (
                    <p className="auth-switch">
                      <button type="button" onClick={() => { setAdminAuthMode("login"); setAdminError(""); setAdminNotice(""); }}>
                        Back to administrator sign in
                      </button>
                      {adminAuthMode === "reset" && <> · <button type="button" onClick={() => setAdminAuthMode("forgot")}>Send a new code</button></>}
                    </p>
                  )}
                  {adminAuthMode === "login" && <p className="admin-secure-note"><span /> Administrator access only</p>}
                </>
              )}
            </section>
          </main>
          <footer className="admin-footer">
            <span>© {new Date().getFullYear()} Summerlight Global Enterprises</span>
            <span>Private administrator access</span>
          </footer>
        </div>
      ) : (
        <>
      {currentPage === "account" && user?.role === "user" && (
        <header className="customer-dashboard-header">
          <a className="brand customer-dashboard-brand" href="#account-overview" aria-label="Summerlight Global Enterprises customer dashboard">
            <span className="brand-mark"><Icon name="leaf" size={22} /></span>
            <span className="brand-name">Summerlight <small>Global Enterprises</small></span>
          </a>
          <nav className="customer-dashboard-nav" aria-label="Customer dashboard">
            <a className="active" href="#account-overview">Overview</a>
            <a href="#account-shop">Browse livestock</a>
            <a href="#account-orders">My orders</a>
          </nav>
          <div className="customer-dashboard-actions">
            <button className="dashboard-basket-button" type="button" onClick={() => setCartOpen(true)}>
              <Icon name="bag" size={16} /> Basket <span>{cartCount}</span>
            </button>
            <button className="dashboard-signout" type="button" onClick={signOut}>Sign out</button>
          </div>
        </header>
      )}
      <main>
        {currentPage === "account" && user?.role === "user" ? (
          <section className="account-page customer-dashboard" id="account-overview">
            <div className="account-welcome customer-dashboard-welcome">
              <div className="dashboard-welcome-copy">
                <p className="eyebrow"><span className="eyebrow-line" /> Customer dashboard</p>
                <h1>Welcome back, <em>{user.name.split(" ")[0]}.</em></h1>
                <p>Your account, orders, and farm stock—all in one place.</p>
              </div>
              <div className="dashboard-welcome-actions">
                <span className="dashboard-session-status"><span /> Account active</span>
                <button className="button button-dark" onClick={() => { setCartOpen(true); }}>View your basket <Icon name="arrow" size={18} /></button>
              </div>
            </div>
            <div className="account-grid">
              <article className="account-card">
                <p className="account-card-label">Your details</p>
                <h2>Account profile</h2>
                <div className="account-detail"><span>Name</span><strong>{user.name}</strong></div>
                <div className="account-detail"><span>Email</span><strong>{user.email}</strong></div>
              </article>
              <article className="account-card">
                <p className="account-card-label">Ready when you are</p>
                <h2>Your basket</h2>
                <p className="account-card-copy">{cartCount ? `${cartCount} item${cartCount === 1 ? "" : "s"} in your basket` : "Your basket is waiting for something good."}</p>
                <button className="account-inline-link" onClick={() => setCartOpen(true)}>Open basket <Icon name="arrow" size={16} /></button>
              </article>
              <article className="account-card">
                <p className="account-card-label">Farm updates</p>
                <h2>Orders & payments</h2>
                <p className="account-card-copy">Track your orders here. The farm verifies payments and updates your order status.</p>
                <a className="account-inline-link" href="#account-orders">View order history <Icon name="arrow" size={16} /></a>
              </article>
            </div>
            <section className="account-shop" id="account-shop" aria-labelledby="account-shop-title">
              <div className="section-heading">
                <div>
                  <p className="eyebrow"><span className="eyebrow-line" /> Browse the farm</p>
                  <h2 id="account-shop-title">Find your next <em>good thing.</em></h2>
                </div>
              </div>
              <div className="stock-toolbar">
                <div className="category-list" role="group" aria-label="Filter dashboard livestock">
                  {categories.map((category) => (
                    <button
                      key={category}
                      className={`category-chip ${activeCategory === category ? "active" : ""}`}
                      onClick={() => setActiveCategory(category)}
                      aria-pressed={activeCategory === category}
                    >
                      {category}
                    </button>
                  ))}
                </div>
                <form className="stock-search" onSubmit={submitStockSearch}>
                  <input
                    type="search"
                    value={stockSearchInput}
                    onChange={(event) => setStockSearchInput(event.target.value)}
                    placeholder="Search livestock"
                    aria-label="Search livestock in your dashboard"
                  />
                  <button type="submit" aria-label="Search dashboard livestock"><Icon name="arrow" size={17} /></button>
                </form>
              </div>
              <p className="stock-count">
                {stockLoading ? "Loading available livestock…" : `Showing ${filteredLivestock.length} available listing${filteredLivestock.length === 1 ? "" : "s"}`}
              </p>
              {stockError && <p className="stock-feedback stock-feedback-error" role="alert">{stockError}</p>}
              {!stockLoading && !stockError && filteredLivestock.length === 0 && (
                <p className="stock-feedback">No livestock listings match your search yet.</p>
              )}
              {!stockError && (
                <div className="stock-grid">
                  {filteredLivestock.map((animal) => (
                    <article className="stock-card" key={`account-${animal.id}`}>
                      <div className="stock-image-wrap">
                        <img className="stock-image" src={animal.image} alt={animal.imageAlt} />
                        <span className="stock-badge"><span />{animal.badge}</span>
                      </div>
                      <div className="stock-info">
                        <div className="stock-title-row">
                          <div><p className="stock-type">{animal.type}</p><h3>{animal.name}</h3></div>
                          <p className="stock-price">{formatCurrency(animal.price)}<small> / {animal.unit}</small></p>
                        </div>
                        <div className="stock-card-bottom">
                          <p>{animal.detail}</p>
                          <div className="stock-card-actions">
                            <button className="add-link" type="button" onClick={() => openLivestockDetails(animal.id)}>Details <span>↗</span></button>
                            <button className="add-link" type="button" onClick={() => addToCart(animal)}>Add to basket <span>+</span></button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            <section className="account-orders" id="account-orders" aria-labelledby="account-orders-title">
              <div className="account-orders-heading">
                <div>
                  <p className="account-card-label">Your activity</p>
                  <h2 id="account-orders-title">Order history</h2>
                </div>
                <button
                  className="account-inline-link"
                  type="button"
                  onClick={() => setMyOrdersRefresh((value) => value + 1)}
                  disabled={myOrdersLoading}
                >
                  {myOrdersLoading ? "Refreshing..." : "Refresh orders"}
                </button>
              </div>
              <p className="account-orders-note">Every new order shows Pending until the farm admin approves it. The farm verifies payments manually.</p>
              {myOrdersError && <p className="form-error" role="alert">{myOrdersError}</p>}
              {myOrdersLoading ? (
                <p className="account-orders-message" role="status">Loading your orders...</p>
              ) : myOrders.length === 0 && !myOrdersError ? (
                <div className="account-orders-empty">
                  <p>You haven’t placed an order yet.</p>
                  <a className="account-inline-link" href="/#our-stock">Browse livestock <Icon name="arrow" size={16} /></a>
                </div>
              ) : myOrders.length > 0 ? (
                <div className="account-order-list">
                  {myOrders.map((order) => {
                    const farmWhatsAppUrl = getFarmWhatsAppUrl(publicSettings.whatsappNumber, order.orderCode);
                    return (
                    <article className="account-order" key={order._id}>
                      <div className="account-order-heading">
                        <div>
                          <p className="account-order-code">Order {order.orderCode}</p>
                          <time className="account-order-date" dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time>
                        </div>
                        <div className="account-order-badges">
                          <span className={`order-status-badge order-status-${order.status}`}>{formatOrderStatus(order.status)}</span>
                          <span className={`order-payment-badge ${order.isPaid ? "is-paid" : "is-unpaid"}`}>
                            {order.isPaid ? "Payment verified" : order.status === "cancelled" ? "Not paid" : "Awaiting verification"}
                          </span>
                        </div>
                      </div>
                      <ul className="account-order-items">
                        {order.items.map((item, index) => (
                          <li key={`${order._id}-${item.livestock || item.name}-${index}`}>
                            <span>{item.quantity} × {item.name} <small>{item.type}</small></span>
                            <strong>{formatCurrency(item.lineTotal)}</strong>
                          </li>
                        ))}
                      </ul>
                      <div className="account-order-meta">
                        <span>Delivery to <strong>{order.deliveryAddress}</strong></span>
                        <span>Contact <strong>{order.customerPhone}</strong></span>
                        {order.notes && <span>Note <strong>{order.notes}</strong></span>}
                      </div>
                      <div className="account-order-total">
                        <span>Subtotal {formatCurrency(order.subtotal)} · Delivery {formatCurrency(order.deliveryFee)}</span>
                        <strong>Total {formatCurrency(order.total)}</strong>
                      </div>
                      <p className="account-payment-note">
                        {order.isPaid
                          ? `Payment verified by the farm${order.paidAt ? ` on ${formatOrderDate(order.paidAt)}` : ""}.`
                          : order.status === "cancelled"
                            ? "This order was cancelled and has no payment recorded."
                            : "The farm will update this order after confirming your payment."}
                        {order.isPaid && order.paymentReference ? ` Reference: ${order.paymentReference}` : ""}
                      </p>
                      {farmWhatsAppUrl && (
                        <a className="account-inline-link account-order-contact" href={farmWhatsAppUrl} target="_blank" rel="noreferrer">
                          Message the farm on WhatsApp <Icon name="arrow" size={16} />
                        </a>
                      )}
                    </article>
                    );
                  })}
                </div>
              ) : null}
              {myOrdersPageInfo?.hasMore && (
                <button className="button button-outline account-load-more" type="button" onClick={loadMoreMyOrders} disabled={myOrdersLoadingMore}>
                  {myOrdersLoadingMore ? "Loading..." : "Load more orders"}
                </button>
              )}
            </section>
          </section>
        ) : user ? (
          <section className="dashboard-route-loading" role="status">
            Opening your {user.role === "admin" ? "farm office" : "account dashboard"}…
          </section>
        ) : (
          <>
        <section className="hero" id="home">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-line" /> A little more life in every pasture</p>
            <h1>Good stock.<br /><em>Better beginnings.</em></h1>
            <p className="hero-description">
              Thoughtfully raised livestock, selected with care. Because the best farms start with the right animals.
            </p>
            <div className="hero-actions">
              <a className="button button-dark" href="#our-stock">Explore our stock <Icon name="arrow" size={18} /></a>
              <a className="underlined-link" href="#our-story">Get to know us</a>
            </div>
            <div className="hero-trust">
              <div className="avatar-stack" aria-hidden="true">
                <span>J</span><span>M</span><span>A</span>
              </div>
              <p><strong>Good people. Good animals.</strong><br />A good start for your farm.</p>
            </div>
          </div>
          <div className="hero-visual">
            <img
              src="https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=1600&q=90"
              alt="A peaceful farm with cattle grazing in a wide green pasture"
            />
            {featuredLivestock.length ? (
              <aside className="hero-featured-stock" aria-label="Featured livestock available to order">
                <div className="hero-featured-heading">
                  <span>Available from the farm</span>
                  <a href="#our-stock">View all <Icon name="arrow" size={14} /></a>
                </div>
                <div className="hero-featured-list">
                  {featuredLivestock.map((animal) => (
                    <article className="hero-featured-item" key={animal.id}>
                      <img src={animal.image} alt="" />
                      <div className="hero-featured-copy">
                        <small>{animal.type}</small>
                        <strong>{animal.name}</strong>
                        <span>{formatCurrency(animal.price)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => orderFeaturedLivestock(animal)}
                        aria-label={user?.role === "user" ? `Order ${animal.name}` : `Sign in to order ${animal.name}`}
                      >
                        <Icon name="bag" size={14} />
                        <span>{user?.role === "user" ? "Order" : "Sign in"}</span>
                      </button>
                    </article>
                  ))}
                </div>
              </aside>
            ) : (
              <div className="image-caption">
                <span className="caption-dot" />
                <span><strong>Raised with room to roam</strong><small>Our place, just outside the everyday</small></span>
              </div>
            )}
            <div className="hero-seal"><span>GOOD<br />BY NATURE</span><Icon name="leaf" size={20} /></div>
          </div>
          <div className="hero-index">01 <span /> 03</div>
        </section>

        <section className="proof-bar reveal" id="promise">
          <p>Farm-raised, never rushed</p><span />
          <p>Carefully selected stock</p><span />
          <p>Here for you after delivery</p><span />
          <p>Good things take good care</p>
        </section>

        <section className="stock-section section-wrap reveal" id="our-stock">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-line" /> From our fields to yours</p>
              <h2>Meet your next <em>good thing.</em></h2>
            </div>
            <a className="underlined-link desktop-only" href="#contact">A question? Talk to a real farmer <Icon name="arrow" size={16} /></a>
          </div>
          <div className="stock-toolbar">
            <div className="category-list" role="group" aria-label="Filter livestock">
              {categories.map((category) => (
                <button
                  key={category}
                  className={`category-chip ${activeCategory === category ? "active" : ""}`}
                  onClick={() => setActiveCategory(category)}
                  aria-pressed={activeCategory === category}
                >
                  {category}
                </button>
              ))}
            </div>
            <form className="stock-search" onSubmit={submitStockSearch}>
              <input
                type="search"
                value={stockSearchInput}
                onChange={(event) => setStockSearchInput(event.target.value)}
                placeholder="Search livestock"
                aria-label="Search livestock"
              />
              <button type="submit" aria-label="Submit livestock search"><Icon name="arrow" size={17} /></button>
            </form>
          </div>
          <p className="stock-count">
            {stockLoading ? "Loading available livestock…" : `Showing ${filteredLivestock.length} available listing${filteredLivestock.length === 1 ? "" : "s"}`}
          </p>
          {stockError && <p className="stock-feedback stock-feedback-error" role="alert">{stockError}</p>}
          {detailError && <p className="stock-feedback stock-feedback-error" role="alert">{detailError}</p>}
          {!stockLoading && !stockError && filteredLivestock.length === 0 && (
            <p className="stock-feedback">No livestock listings match your search yet. Please check back soon or contact the farm.</p>
          )}
          {!stockError && (
          <div className="stock-grid">
            {filteredLivestock.map((animal) => (
              <article className="stock-card" key={animal.id}>
                <div className="stock-image-wrap">
                  <img className="stock-image" src={animal.image} alt={animal.imageAlt} />
                  <span className="stock-badge"><span />{animal.badge}</span>
                  <button className="quick-add" onClick={() => addToCart(animal)} aria-label={`Add ${animal.name} to basket`}>+</button>
                </div>
                <div className="stock-info">
                  <div className="stock-title-row">
                    <div><p className="stock-type">{animal.type}</p><h3>{animal.name}</h3></div>
                    <p className="stock-price">{formatCurrency(animal.price)}<small> / {animal.unit}</small></p>
                  </div>
                  <div className="stock-card-bottom">
                    <p>{animal.detail}</p>
                    <div className="stock-card-actions">
                      <button className="add-link" onClick={() => openLivestockDetails(animal.id)}>Details <span>↗</span></button>
                      <button className="add-link" onClick={() => addToCart(animal)}>Add to basket <span>+</span></button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
          )}
          <div className="catalog-note">
            <span className="catalog-icon"><Icon name="leaf" size={20} /></span>
            <p><strong>Looking for something specific?</strong><br />Contact the farm to discuss availability, delivery, and the right fit for your farm.</p>
            <a className="underlined-link" href="#contact">Ask us <Icon name="arrow" size={16} /></a>
          </div>
        </section>

        <section className="story-section reveal" id="our-story">
          <div className="story-image">
            <img src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=85" alt="Golden light over a family farm at sunset" />
            <div className="story-note"><span>EST.</span><strong>2012</strong><small>GROWING TOGETHER</small></div>
          </div>
          <div className="story-copy">
            <p className="eyebrow"><span className="eyebrow-line" /> Small farm, big heart</p>
            <h2>Good animals come<br />from <em>good days.</em></h2>
            <p>We believe healthy animals and thriving farms begin with a little more thought. We raise ours at their own pace, in open pastures, with the kind of everyday care that makes all the difference.</p>
            <p>Now we’re sharing that care with the people who make a living from the land, too.</p>
            <a className="button button-outline" href="#contact">A little about us <Icon name="arrow" size={18} /></a>
          </div>
        </section>

        <section className="care-section section-wrap reveal">
          <div className="care-heading">
            <p className="eyebrow"><span className="eyebrow-line" /> The Summerlight Global Enterprises way</p>
            <h2>It’s the little things<br />that make <em>good stock.</em></h2>
          </div>
          <div className="care-list">
            <article><span className="care-number">01</span><div><h3>Room to be themselves</h3><p>Open pasture, fresh air, and space to move. It’s a better life for them and a better start for you.</p></div></article>
            <article><span className="care-number">02</span><div><h3>Picked with purpose</h3><p>We know every animal by name. Each one is chosen for health, temperament, and the life ahead.</p></div></article>
            <article><span className="care-number">03</span><div><h3>Good neighbors, always</h3><p>Our relationship doesn’t end at delivery. We’re here for honest advice and a hand when you need one.</p></div></article>
          </div>
        </section>

        <section className="contact-banner reveal" id="contact">
          <div><p className="eyebrow"><span className="eyebrow-line" /> Pull up a chair</p><h2>Let’s find your <em>good thing.</em></h2><p>Have a question or looking for something specific? We’d love to hear from you.</p></div>
          <a className="button button-light" href="mailto:hello@herdandhollow.com?subject=Hello%20from%20your%20website">Say hello <Icon name="arrow" size={18} /></a>
          <div className="banner-decoration" aria-hidden="true"><Icon name="leaf" size={126} /></div>
        </section>
          </>
        )}
      </main>

      {!user && <footer className="site-footer">
        <a className="brand footer-brand" href="#home"><span className="brand-mark"><Icon name="leaf" size={23} /></span><span className="brand-name">Summerlight <small>Global Enterprises</small></span></a>
        <p>Thoughtful livestock. A little more life in every pasture.</p>
        <div className="footer-links"><a href="#our-stock">Our stock</a><a href="#our-story">Our story</a><a href="#contact">Get in touch</a></div>
        <div className="footer-developer-contact">
          <span>Website developer</span>
          <a href="mailto:jamesagbonoarue@gmail.com">jamesagbonoarue@gmail.com</a>
          <a href="tel:09039376584">09039376584</a>
        </div>
        <small>© {new Date().getFullYear()} Summerlight Global Enterprises. Made with care.</small>
      </footer>}

      {cartOpen && (
        <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && setCartOpen(false)}>
          <aside className="side-panel" aria-label="Your basket">
            <div className="panel-heading"><div><p className="eyebrow">Good choices</p><h2>Your basket <span>({cartCount})</span></h2></div><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close basket"><Icon name="close" /></button></div>
            {cart.length ? (
              <>
                <div className="cart-items">
                  {cart.map((item) => (
                    <div className="cart-item" key={item.id}>
                      <img src={item.image} alt="" />
                      <div className="cart-item-detail"><h3>{item.name}</h3><p>{formatCurrency(item.price)} / {item.unit}</p><div className="quantity-control"><button onClick={() => updateQuantity(item.id, -1)} aria-label={`Remove one ${item.name}`}>−</button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.id, 1)} aria-label={`Add one ${item.name}`}>+</button></div></div>
                      <strong>{formatCurrency(item.price * item.quantity)}</strong>
                    </div>
                  ))}
                </div>
                <div className="cart-summary"><div><span>Livestock subtotal</span><strong>{formatCurrency(cartTotal)}</strong></div><p>Delivery fee is added from the farm settings and confirmed on WhatsApp.</p><button className="button button-dark full-button" onClick={checkout}>{user ? "Continue to order" : "Sign in to continue"} <Icon name="arrow" size={18} /></button><small>Order and delivery details are confirmed with the farm.</small></div>
              </>
            ) : (
              <div className="empty-cart"><span className="empty-bag"><Icon name="bag" size={25} /></span><h3>A little room for something good.</h3><p>Your basket is empty. Browse our stock and find the right fit for your farm.</p><button className="button button-dark" onClick={() => { setCartOpen(false); document.querySelector("#our-stock").scrollIntoView({ behavior: "smooth" }); }}>Explore our stock <Icon name="arrow" size={18} /></button></div>
            )}
          </aside>
        </div>
      )}

      {selectedAnimal && (
        <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && setSelectedAnimal(null)}>
          <section className="animal-detail-card" aria-labelledby="animal-detail-title">
            <button className="icon-button animal-detail-close" onClick={() => setSelectedAnimal(null)} aria-label="Close livestock details"><Icon name="close" /></button>
            <img src={selectedAnimal.image} alt={selectedAnimal.imageAlt} />
            <div className="animal-detail-copy">
              <p className="eyebrow"><span className="eyebrow-line" /> {selectedAnimal.type}</p>
              <h2 id="animal-detail-title">{selectedAnimal.name}</h2>
              <p className="animal-detail-price">{formatCurrency(selectedAnimal.price)} <span>/ each</span></p>
              <p className="animal-detail-meta">{selectedAnimal.weight} kg · {selectedAnimal.badge}</p>
              <p className="animal-description">{selectedAnimal.description}</p>
              {detailError && <p className="form-error" role="alert">{detailError}</p>}
              <button className="button button-dark full-button" onClick={() => { addToCart(selectedAnimal); setSelectedAnimal(null); }}>Add to basket <Icon name="arrow" size={18} /></button>
            </div>
          </section>
        </div>
      )}

      {checkoutOpen && (
        <div className="overlay auth-overlay" onMouseDown={(event) => event.target === event.currentTarget && setCheckoutOpen(false)}>
          <section className="auth-card checkout-card" aria-labelledby="checkout-title">
            <button className="icon-button auth-close" onClick={() => setCheckoutOpen(false)} aria-label="Close order form"><Icon name="close" /></button>
            {orderConfirmation ? (
              <>
                <span className="order-success-mark"><Icon name="leaf" size={24} /></span>
                <p className="eyebrow"><span className="eyebrow-line" /> Order received</p>
                <h2 id="checkout-title">You’re one step away.</h2>
                <p className="auth-intro">Order <strong>{orderConfirmation.orderCode}</strong> has been saved and is Pending admin approval. Track it in your dashboard or message the farm on WhatsApp.</p>
                <a className="button button-dark full-button" href={orderConfirmation.whatsappUrl} target="_blank" rel="noreferrer">
                  Continue on WhatsApp <Icon name="arrow" size={18} />
                </a>
                <button className="account-inline-link order-history-link" type="button" onClick={() => { setCheckoutOpen(false); navigateTo("/account"); }}>
                  View my orders <Icon name="arrow" size={16} />
                </button>
                <button className="admin-signout" onClick={() => setCheckoutOpen(false)}>Continue browsing</button>
              </>
            ) : (
              <>
                <p className="eyebrow"><span className="eyebrow-line" /> Almost home</p>
                <h2 id="checkout-title">Delivery details</h2>
                <p className="auth-intro">We’ll save your order and open WhatsApp so the farm can confirm the details with you.</p>
                <div className="checkout-summary">
                  <span>{cartCount} item{cartCount === 1 ? "" : "s"} · livestock subtotal</span>
                  <strong>{formatCurrency(cartTotal)}</strong>
                </div>
                <p className="checkout-delivery-note">Delivery fee is added automatically from the farm’s settings.</p>
                <form className="auth-form" onSubmit={submitOrder} onChange={() => setCheckoutError("")}>
                  <label>Contact phone<input name="phone" type="tel" autoComplete="tel" placeholder="Include your country code" required /></label>
                  <label>Delivery address<textarea name="deliveryAddress" rows="3" placeholder="Where should we deliver?" required /></label>
                  <label>Notes for the farm <span className="optional-label">Optional</span><textarea name="notes" rows="2" maxLength="1000" placeholder="Anything else we should know?" /></label>
                  <p className="form-error" role="alert">{checkoutError}</p>
                  <button className="button button-dark full-button" type="submit" disabled={checkoutPending}>
                    {checkoutPending ? "Saving your order..." : "Place order"}
                    <Icon name="arrow" size={18} />
                  </button>
                </form>
                <p className="auth-privacy">No online payment is taken. Delivery is confirmed with the farm.</p>
              </>
            )}
          </section>
        </div>
      )}

      {authOpen && (
        <div className="overlay auth-overlay" onMouseDown={(event) => event.target === event.currentTarget && setAuthOpen(false)}>
          <section className="auth-card" aria-labelledby="auth-title">
            <button className="icon-button auth-close" onClick={() => setAuthOpen(false)} aria-label="Close sign in"><Icon name="close" /></button>
            <a className="brand auth-brand" href="#home"><span className="brand-mark"><Icon name="leaf" size={22} /></span><span className="brand-name">Summerlight <small>Global Enterprises</small></span></a>
            <p className="eyebrow">{authMode === "login" ? "Welcome back" : authMode === "register" ? "Come on in" : "Account recovery"}</p>
            <h2 id="auth-title">{authMode === "login" ? "Good to see you." : authMode === "register" ? "Let’s get acquainted." : authMode === "forgot" ? "Forgot your password?" : "Choose a new password"}</h2>
            <p className="auth-intro">
              {authMode === "login"
                ? "Sign in to keep your farm details close."
                : authMode === "register"
                  ? "Create an account to start your journey with us."
                  : authMode === "forgot"
                    ? "We’ll email a six-digit verification code to your account."
                    : `Enter the six-digit code sent to ${resetEmail} and choose a new password.`}
            </p>
            {authNotice && <p className="auth-notice" role="status">{authNotice}</p>}
            <form
              key={authMode}
              className="auth-form"
              onSubmit={(event) => authMode === "forgot"
                ? submitPasswordResetRequest(event, "user")
                : authMode === "reset"
                  ? submitPasswordReset(event, "user")
                  : submitAuth(event)}
              onChange={() => setAuthError("")}
            >
              {authMode === "register" && <label>Your name<input name="name" type="text" autoComplete="name" placeholder="How should we call you?" required minLength="2" /></label>}
              {authMode === "reset" ? (
                <>
                  <label>Six-digit code<input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" placeholder="000000" required /></label>
                  <label>New password<input name="password" type="password" autoComplete="new-password" placeholder="At least 6 characters" required minLength="6" /></label>
                </>
              ) : (
                <>
                  <label>Email address<input name="email" type="email" autoComplete="email" defaultValue={authMode === "forgot" ? resetEmail : ""} placeholder="you@yourfarm.com" required /></label>
                  {["login", "register"].includes(authMode) && <label>Password<input name="password" type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} placeholder="At least 6 characters" required minLength="6" /></label>}
                </>
              )}
              <p className="form-error" role="alert">{authError}</p>
              <button className="button button-dark full-button" type="submit" disabled={authPending}>
                {authPending
                  ? authMode === "forgot" ? "Sending code..." : authMode === "reset" ? "Updating password..." : "Please wait..."
                  : authMode === "login" ? "Sign in" : authMode === "register" ? "Create account" : authMode === "forgot" ? "Email me a code" : "Reset password"}
                <Icon name="arrow" size={18} />
              </button>
            </form>
            {authMode === "login" ? (
              <>
                <p className="auth-switch">New around here? <button onClick={() => { setAuthMode("register"); setAuthError(""); setAuthNotice(""); }}>Create an account</button></p>
                <p className="auth-switch"><button onClick={() => { setAuthMode("forgot"); setAuthError(""); setAuthNotice(""); }}>Forgot password?</button></p>
              </>
            ) : authMode === "register" ? (
              <p className="auth-switch">Already have an account? <button onClick={() => { setAuthMode("login"); setAuthError(""); setAuthNotice(""); }}>Sign in</button></p>
            ) : (
              <p className="auth-switch">
                <button onClick={() => { setAuthMode("login"); setAuthError(""); setAuthNotice(""); }}>Back to sign in</button>
                {authMode === "reset" && <> · <button onClick={() => { setAuthMode("forgot"); setAuthError(""); setAuthNotice(""); }}>Send a new code</button></>}
              </p>
            )}
            <p className="auth-privacy">Your details stay with us, always.</p>
          </section>
        </div>
      )}
        </>
      )}
    </>
  );
}

export default App;
